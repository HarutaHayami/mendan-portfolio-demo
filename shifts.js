let shiftView=false;
let editorMonth;
const shiftDate=(key,day)=>key+'-'+String(day).padStart(2,'0');
const monthLength=key=>new Date(Number(key.slice(0,4)),Number(key.slice(5)),0).getDate();
const shiftFor=(date,id)=>state.shiftsByDate?.[date]?.[id];
const weekdayText='日月火水木金土';
const shiftLabel=shift=>shift===undefined?'未設定':shift===null?'休み':format(shift[0])+'〜'+format(shift[1]);
const shiftName=value=>tutorDisplayName(schoolCell(value)).replace(/\s/g,'').replaceAll('瀧','滝').replaceAll('澤','沢');
function shiftTutors(){
  return state.slots.filter(Boolean).map(id=>tutors.find(t=>t.id===id)).filter(Boolean);
}
function shiftWarning(date,id,start,duration){
  const [open,close]=hoursForDate(date);
  const shift=shiftFor(date,id);
  const end=start+duration;
  if(shift===null)return 'この日は担当者の勤務予定がありません。';
  if(shift && (start<shift[0] || end>shift[1]))return '担当者の勤務時間（'+shiftLabel(shift)+'）外です。';
  if(start<open+30 || end>close-30)return '開校直後または閉校前の30分にかかっています。';
  if(shift && (start<shift[0]+30 || end>shift[1]-30))return '出勤直後または退勤前の30分にかかっています。';
  return '';
}
function meetingSlots(date,duration){
  const [open,close]=hoursForDate(date);
  const id=fields.proxy.value || fields.tutor.value;
  const shift=shiftFor(date,id);
  const student=activeStudent || state.roster.find(item=>!item.unassigned && item.tutor===fields.tutor.value && item.name===fields.student.value.trim())?.id;
  const events=state.events.filter(e=>!isAbsence(e) && e.id!==editingId && e.date===date);
  const result=[];
  for(let start=Math.ceil(open/30)*30;start+duration<=close;start+=30){
    const overlapping=events.filter(e=>e.start<start+duration && start<e.start+e.duration);
    const busy=Boolean(student && overlapping.some(e=>e.studentId===student));
    const count=conflicts({id:editingId,tutor:id,start,date,duration},overlapping);
    const onDuty=shift && start>=shift[0] && start+duration<=shift[1];
    const warning=shiftWarning(date,id,start,duration);
    result.push({start,onDuty,warning,count,busy,blocked:count>=2 || busy});
  }
  return result;
}
function renderShiftPicker(){
  const root=get('shift-picker');
  const id=fields.proxy.value || fields.tutor.value;
  const tutor=tutors.find(t=>t.id===id);
  if(!tutor || !editorMonth)return;
  const heading=node('div',undefined,'shift-heading');
  const [year,number]=editorMonth.split('-').map(Number);
  const monthInput=document.createElement('input');
  monthInput.type='month';
  monthInput.value=editorMonth;
  monthInput.setAttribute('aria-label','勤務を表示する月');
  monthInput.onchange=()=>{
    if(!monthInput.value){monthInput.value=editorMonth;return;}
    editorMonth=monthInput.value;
    fields.day.value='';
    fields.start.value='';
    populateTimes();
  };
  heading.append(node('strong',tutor.name+'の勤務'),monthInput);
  get('date-label').textContent=number+'月の面談日';
  root.replaceChildren(heading);
  const grid=node('div',undefined,'shift-month');
  for(const ch of weekdayText)grid.append(node('span',ch));
  const today=localDate();
  const selected=Number(fields.day.value);
  const duration=Number(fields.duration.value);
  let selectedSlots=[], selectedDate;
  let known=false;
  for(let day=1;day<=monthLength(editorMonth);day++){
    const date=shiftDate(editorMonth,day);
    const shift=shiftFor(date,id);
    if(shift!==undefined)known=true;
    const closed=hoursForDate(date)[1]===0;
    const slots=(shift || day===selected)?meetingSlots(date,duration):[];
    if(day===selected){selectedSlots=slots;selectedDate=date;}
    const onDuty=slots.filter(slot=>slot.onDuty && !slot.blocked);
    const free=onDuty.some(slot=>!slot.count && !slot.warning);
    const cls=closed?'closed':shift?(free?'free':onDuty.length?'limited':'full'):'';
    const dayButton=button(String(day),()=>{
      fields.day.value=day;
      populateTimes();
    },cls);
    if(day===1)dayButton.style.gridColumnStart=new Date(year,number-1,1).getDay()+1;
    dayButton.disabled=closed;
    dayButton.setAttribute('aria-pressed',String(day===selected));
    if(date===today)dayButton.setAttribute('aria-current','date');
    const count=state.events.filter(e=>e.date===date && actualTutor(e)===id && e.id!==editingId).length;
    const events=schoolEventsOn(date);
    dayButton.title=date+'　'+(closed?'休校':shiftLabel(shift))+'　面談'+count+'件'+
      (events.length?'　'+events.map(schoolEventLabel).join('、'):'');
    dayButton.setAttribute('aria-label',dayButton.title);
    dayButton.append(node('small',closed?'休校':shift?count+'件':''));
    if(events.length)dayButton.append(node('small',[...new Set(events.map(event=>event.kind==='exam'?'模試':'HR'))].join('・'),'school-event-label'));
    grid.append(dayButton);
  }
  root.append(grid,node('p',known?'緑 空きあり　橙 要確認　赤 空きなし':'今月の勤務は未設定です。日付を選ぶと面談可能時間が表示されます。','shift-key'));
  if(!selectedDate)return;
  const selectedShift=shiftFor(selectedDate,id);
  for(const event of schoolEventsOn(selectedDate))root.append(node('span',schoolEventLabel(event),event.kind==='exam'?'school-event-label school-exam':'school-event-label'));
  root.append(node('strong',selected+'日'+(selectedShift?'　勤務 '+shiftLabel(selectedShift):'')));
  const times=node('div',undefined,'shift-times');
  for(const slot of selectedSlots){
    const label=slot.busy?'生徒重複':slot.count?slot.count+'件':slot.warning?
      (slot.onDuty || shiftFor(selectedDate,id)===undefined?'要確認':'勤務外'):'空き';
    const choice=button(format(slot.start),()=>{
      fields.start.value=String(slot.start);
      updateEnd();
    },slot.blocked?'full':slot.warning || slot.count?'limited':'free');
    choice.append(node('small',label));
    choice.disabled=slot.blocked;
    choice.title=slot.warning || label;
    choice.setAttribute('aria-pressed',String(fields.start.value===String(slot.start)));
    times.append(choice);
  }
  if(!selectedSlots.length)times.append(node('span','選択できる時間がありません。'));
  root.append(times);
}
function setupShiftView(){
  get('shifts-button').onclick=()=>{
    shiftView=!shiftView;
    todayView=false;
    stamping=false;
    render();
  };
  let startedOnBackground=false;
  const onScheduleBackground=event=>shiftView && !selectedTutor && !document.querySelector('dialog[open]') &&
    (event.target===document.body || event.target===get('schedule') || event.target===document.querySelector('main'));
  document.addEventListener('pointerdown',event=>{
    startedOnBackground=event.button===0 && onScheduleBackground(event);
  });
  document.addEventListener('pointercancel',()=>{startedOnBackground=false;});
  document.addEventListener('click',event=>{
    const close=startedOnBackground && onScheduleBackground(event);
    startedOnBackground=false;
    if(close)get('shifts-button').click();
  });
  get('shift-mode').onchange=()=>get('shift-hours').hidden=get('shift-mode').value!=='work';
  get('shift-close').onclick=()=>get('shift-dialog').close();
}
function renderShiftView(schedule){
  schedule.className='shift-view';
  const key=dateKey(1).slice(0,7);
  const staff=shiftTutors().filter(t=>!selectedTutor || selectedTutor===t.id);
  const title=node('div',undefined,'shift-heading');
  title.append(node('h2',selectedTutor?staff[0].name+'の勤務表':'全チューターの勤務表'));
  if(selectedTutor)title.append(button('全員の勤務表',()=>{selectedTutor=null;render();}));
  if(!selectedTutor)title.append(button('模試・HR',openSchoolEvents));
  schedule.append(title,node('p','セルを押して勤務を編集','muted'));
  if(selectedTutor){
    const tutor=staff[0];
    const calendar=node('div',undefined,'personal-month');
    calendar.style.setProperty('--staff',tutorColor(tutor.id));
    for(const ch of weekdayText)calendar.append(node('b',ch));
    for(let day=1;day<=daysInMonth();day++){
      const date=shiftDate(key,day);
      const shift=shiftFor(date,tutor.id);
      const cell=button(String(day),()=>editShift(date,tutor),shift?'working':'');
      if(day===1)cell.style.gridColumnStart=month.getDay()+1;
      if(date===localDate())cell.setAttribute('aria-current','date');
      if(shift)cell.append(node('strong',shiftLabel(shift)));
      const count=dayEvents(tutor.id,day).length;
      if(count)cell.append(node('small','面談 '+count+'件'));
      if(hoursForDate(date)[1]===0)cell.append(node('small','休校'));
      calendar.append(cell);
    }
    schedule.append(calendar);
    return;
  }
  const wrap=node('div',undefined,'shift-scroll');
  const table=node('table');
  const head=table.createTHead().insertRow();
  head.append(node('th','担当'));
  const dates=Array.from({length:daysInMonth()},(_,i)=>shiftDate(key,i+1));
  const today=localDate();
  for(const date of dates){
    const weekday=new Date(date).getUTCDay();
    const cell=node('th',String(Number(date.slice(-2))),date===today?'current':weekday===0?'sun':weekday===6?'sat':'');
    cell.append(node('small',weekdayText[weekday]));
    if(hoursForDate(date)[1]===0)cell.append(node('small','休校'));
    for(const event of schoolEventsOn(date)){
      const fullLabel=schoolEventLabel(event);
      const letters=Array.from(event.title);
      const compact=event.kind==='exam' && letters.length>5;
      const label=node('small',compact?schoolEventLabel({...event,title:letters.slice(0,5).join('')+'…'}):fullLabel,
        event.kind==='exam'?'school-event-label school-exam':'school-event-label');
      if(compact){label.title=fullLabel;label.setAttribute('aria-label',fullLabel);}
      cell.append(label);
    }
    head.append(cell);
  }
  const body=table.createTBody();
  for(const tutor of staff){
    const row=body.insertRow();
    row.style.setProperty('--staff',tutorColor(tutor.id));
    const name=node('th');
    name.append(button(tutor.name,()=>{selectedTutor=tutor.id;render();}));
    row.append(name);
    for(const date of dates){
      const shift=shiftFor(date,tutor.id);
      const cell=row.insertCell();
      if(date===today)cell.className='current';
      const entry=button(shift?format(shift[0]):'',()=>editShift(date,tutor),shift?'working':'');
      if(shift)entry.append(node('small',format(shift[1])));
      entry.title=tutor.name+'　'+date+'　'+shiftLabel(shift);
      entry.setAttribute('aria-label',entry.title);
      cell.append(entry);
    }
  }
  wrap.append(table);
  schedule.append(wrap);
  const visibleRows=Array.from(body.rows).slice(0,6);
  const visibleHeight=visibleRows.reduce((height,row)=>height+row.getBoundingClientRect().height,head.getBoundingClientRect().height);
  wrap.style.setProperty('--shift-visible-height',Math.ceil(visibleHeight+wrap.offsetHeight-wrap.clientHeight)+'px');
}
function editShift(date,tutor){
  const shift=shiftFor(date,tutor.id);
  get('shift-title').textContent=tutor.name+'　'+date;
  get('shift-error').textContent='';
  get('shift-mode').value=shift===null?'off':'work';
  get('shift-mode').onchange();
  const [start,end]=shift||hoursForDate(date);
  get('shift-in').value=end?format(start):'';
  get('shift-out').value=end?format(end):'';
  get('shift-form').onsubmit=async event=>{
    event.preventDefault();
    try{
      const mode=get('shift-mode').value;
      const value=mode==='work'?shiftRange(get('shift-in').value,get('shift-out').value):mode==='off'?null:undefined;
      await saveShifts({},[{date,id:tutor.id,value}]);
      get('shift-dialog').close();
    }catch(error){get('shift-error').textContent=error.message;}
  };
  get('shift-dialog').showModal();
}
function shiftRange(from,to){
  const start=clockMinutes(from),end=clockMinutes(to);
  if(![from,to].every(v=>/^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(v)) || start%5 || end%5 || !(start<end))
    throw Error('出勤・退勤を5分刻みで確認してください。');
  return [start,end];
}
async function saveShifts(hours,changes,exams=[]){
  const shiftsByDate={...state.shiftsByDate};
  for(const {date,id,value} of changes){
    const row={...shiftsByDate[date]};
    if(value===undefined)delete row[id];
    else row[id]=value;
    if(Object.keys(row).length)shiftsByDate[date]=row;
    else delete shiftsByDate[date];
  }
  const schoolEvents=exams.length?mergeSchoolEvents(state.schoolEvents??[],exams):state.schoolEvents;
  await persist({...state,shiftsByDate,hoursByDate:{...state.hoursByDate,...hours},schoolEvents},'shiftsSaved');
}

﻿
// 12月の校舎様式では「日・曜日・イベント・開校・閉校」の後に先生別の出退勤列が続く。
function schoolDay(value,key){
  const text=schoolCell(value).replace(/\s*\([日月火水木金土]\)$/,'');
  const match=text.match(/^(?:(?:(20\d\d)[年.\/-])?(\d{1,2})[月.\/-])?(\d{1,2})日?$/);
  if(!match || (match[1] && match[1]!==key.slice(0,4)) || (match[2] && +match[2]!==+key.slice(-2)))return null;
  const day=Number(match[3]);
  return day>=1 && day<=monthLength(key)?day:null;
}
function excelTime(value){
  const text=schoolCell(value);
  if(/^(?:[01]?\d|2[0-3]):[0-5]\d(?::00)?$/.test(text))return format(clockMinutes(text));
  if(/^\d{1,2}$/.test(text) && +text<24)return format(+text*60);
  if(/^0\.\d+$/.test(text))return format(Math.round(+text*1440));
  return text;
}
function followingMonth(key){
  const [year,month]=key.split('-').map(Number);
  return month===12?(year+1)+'-01':year+'-'+String(month+1).padStart(2,'0');
}
function readSchoolSheet(rows,key,staff,sheetName,firstRow=1){
  const clean=rows.map(row=>row.map(cell=>schoolCell(cell).replace(/\s/g,'')));
  const current={hours:[],shifts:[],exams:[]}, following={hours:[],shifts:[],exams:[]}, notes=new Set();
  const openLabel=/^開校(時間|時刻)?$/,closeLabel=/^閉校(時間|時刻)?$/;
  const heading=clean.findIndex(row=>row.some(x=>openLabel.test(x)) && row.some(x=>closeLabel.test(x)));
  const pair=clean.findIndex(row=>row.some((v,i)=>/^出(勤|勤時間)?$/.test(v) && /^退(勤|勤時間)?$/.test(row[i+1])));
  const top=heading>=0?heading:pair;
  if(top<0)return {...current,following,notes:[]};
  const header=clean[top];
  const title=clean.slice(0,top).flat().filter(Boolean).join(' ');
  const monthMatch=title.match(/(?:^|\s)(20\d{2})\s*年?\s*(\d{1,2})\s*月/) || sheetName.match(/^(20\d{2})[.年/-](\d{1,2})月?$/);
  const monthOnly=sheetName.match(/^(\d{1,2})月$/) || title.match(/(?:^|\s)(\d{1,2})\s*月(?:\s|$)/);
  if((monthMatch && monthMatch[1]+'-'+monthMatch[2].padStart(2,'0')!==key) ||
     (monthOnly && +monthOnly[1]!==+key.slice(-2)))return {...current,following,notes:[sheetName+' は対象月と異なるため除外しました。']};
  const open=header.findIndex(x=>openLabel.test(x)), close=header.findIndex(x=>closeLabel.test(x));
  const status=header.findIndex(x=>['イベント','区分','休校'].includes(x));
  const examColumns=header.flatMap((name,i)=>/模試|行事|^イベント$|^校舎予定$/.test(name)?[i]:[]);
  const columns=[];
  function addColumn(index,name,paired){
    const matches=staff.filter(t=>shiftName(t.name)===shiftName(name));
    if(matches.length===1)columns.push({index,tutor:matches[0],paired});
    else if(paired)notes.add((name||'列'+(index+1))+' は名簿と照合できず除外しました。');
  }
  if(pair>=0){
    clean[pair].forEach((value,index)=>{
      if(!/^出(勤|勤時間)?$/.test(value) || !/^退(勤|勤時間)?$/.test(clean[pair][index+1]))return;
      const above=clean.slice(Math.max(0,pair-3),pair).reverse();
      const name=above.map(row=>row[index]||row[index+1]).find(Boolean);
      addColumn(index,name,true);
    });
  }else header.forEach((name,index)=>{if(name)addColumn(index,name,false);});
  const data=clean.slice(Math.max(top,pair)+1);
  let dateIndex=header.findIndex(x=>['日','日付','月日'].includes(x));
  if(dateIndex<0){
    const boundary=open>=0?open:columns[0]?.index??1;
    dateIndex=header.findIndex((_,i)=>i<boundary && data.some(row=>schoolDay(row[i],key)));
    if(dateIndex<0)dateIndex=0;
  }
  const next=followingMonth(key);
  let period=key, previousDay=0;
  for(const [offset,row] of data.entries()){
    const raw=schoolCell(row[dateIndex]).replace(/\s*\([日月火水木金土]\)$/,'');
    const bare=/^\d{1,2}日?$/.test(raw);
    // 日だけの列では、月末から1日へ続いたときだけ翌月と判断する。
    if(bare){
      if(period===key && previousDay===monthLength(key) && schoolDay(raw,next)===1)period=next;
    }else if(schoolDay(raw,key))period=key;
    else if(schoolDay(raw,next))period=next;
    else continue;
    const day=schoolDay(raw,period);
    if(!day)continue;
    previousDay=day;
    const destination=period===key?current:following;
    const source=sheetName+' '+(firstRow+Math.max(top,pair)+1+offset)+'行';
    const record=(list,values)=>list.push(Object.assign(values,{source}));
    for(const column of examColumns){
      const title=schoolCell(rows[Math.max(top,pair)+1+offset][column]);
      if(title && (/模試/.test(title) || /模試/.test(header[column]))){
        const date=shiftDate(period,day);
        destination.exams.push({id:'excel:'+date+':'+title.replace(/\s/g,''),source:'excel',kind:'exam',date,title});
      }
    }
    const from=excelTime(row[open]),to=excelTime(row[close]);
    const closed=[from,to,row[status]].some(v=>/^休校(日)?$/.test(v));
    if(closed)record(destination.hours,[day,'休校']);
    else if(from || to)record(destination.hours,[day,from,to]);
    // 出退勤が全員空の行は、希望だけが記入された翌月など。休みで上書きしない。
    if(!columns.some(({index,paired})=>row[index] || (paired && row[index+1])))continue;
    for(const {index,tutor,paired} of columns){
      const cell=row[index]||'';
      const range=paired?[cell,row[index+1]||'']:cell.split(/[~〜～\-−–ー]/);
      if(!cell && !range[1]){
        if(paired && from && to && !closed)record(destination.shifts,[day,tutor.name,'休み']);
        continue;
      }
      if(/^(休み?|公休|休日|×|-)$/.test(cell) && !range[1]){
        record(destination.shifts,[day,tutor.name,'休み']);
        continue;
      }
      const start=excelTime(range[0]),end=excelTime(range[1]);
      try{
        if(range.length!==2)throw Error();
        shiftRange(start,end);
      }catch{
        notes.add(shiftDate(period,day)+' '+tutor.name+'（'+(start||'未入力')+'〜'+(end||'未入力')+'）は出退勤が不完全なため除外しました。');
        continue;
      }
      record(destination.shifts,[day,tutor.name,start,end]);
    }
  }
  return {...current,following,notes:[...notes]};
}
function parseShiftPreview(text,key){
  const staff=shiftTutors();
  const changes=[], seen=new Set();
  for(const line of text.split(/\r?\n/)){
    if(!line.trim())continue;
    const [number,name,from,to,...rest]=schoolCell(line).split(/\s*,\s*/);
    const day=schoolDay(number,key);
    const matches=staff.filter(t=>shiftName(t.name)===shiftName(name));
    if(!day || !name || matches.length!==1 || rest.length)throw Error('日付・先生名・列数を確認してください。 '+line);
    const id=matches[0].id;
    const date=shiftDate(key,day);
    const unique=date+'/'+id;
    if(seen.has(unique))throw Error(date+' の勤務が重複しています。 '+line);
    seen.add(unique);
    try{
      const value=from==='休み' && to===undefined?null:shiftRange(from,to);
      changes.push({date,id,value});
    }catch(error){throw Error(error.message+' '+line);}
  }
  return changes;
}
function mergeSchoolRows(rows,isShift){
  const groups=new Map(), unique=[], conflicts=[];
  let merged=0;
  for(const row of rows){
    const key=isShift?row[0]+'/'+shiftName(row[1]):row[0];
    if(!groups.has(key))groups.set(key,new Map());
    const options=groups.get(key), value=JSON.stringify(row.slice(isShift?2:1));
    if(options.has(value))merged++;
    else options.set(value,{row,sources:[]});
    options.get(value).sources.push(row.source);
  }
  for(const options of groups.values()){
    if(options.size===1)unique.push(options.values().next().value.row);
    else conflicts.push([...options.values()]);
  }
  return {unique,conflicts,merged};
}
function schoolWorkbookRows(reader,ws){
  const rows=reader.utils.sheet_to_json(ws,{header:1,raw:true,defval:''});
  for(const row of rows)row.forEach((value,i)=>{
    if(!(value instanceof Date))return;
    // 表示形式が「d」の日番号 1〜31 は Excel 上の 1900 年 1 月の日付になる。
    if(value.getFullYear()===1900 && value.getMonth()===0 && !value.getHours() && !value.getMinutes()){
      row[i]=value.getDate();
    }else row[i]=value.getFullYear()<1901?format(value.getHours()*60+value.getMinutes()):
      [value.getFullYear(),value.getMonth()+1,value.getDate()].join('/');
  });
  return rows;
}
function importStaffing(date,hours,changes){
  const weekday=new Date(date+'T00:00:00Z').getUTCDay();
  const weekend=weekday===0 || weekday===6;
  const holiday=weekend || state.hoursByDate?.[date]?.kind==='holiday';
  const shifts={...state.shiftsByDate?.[date],...changes};
  const [open,close]=hours?.kind==='closed'?[0,0]:hours?.kind==='custom'?[hours.start,hours.end]:hoursForDate(date);
  const coverage=Object.values(shifts).filter(Boolean);
  const morning=coverage.filter(([start,end])=>start<Math.min(720,close) && end>open).length;
  const closing=coverage.filter(([start,end])=>start<close && end>=close).length;
  const warnings=[];
  if(open<close && closing===1)warnings.push('閉校1人');
  if(holiday && open<Math.min(720,close) && morning===1)warnings.push('午前1人');
  return {weekday,holiday,warnings};
}

function setupShiftImport(){
  const dialog=get('school-dialog'), target=get('school-month'), file=get('school-file');
  const hours=get('school-preview'), shifts=get('shift-preview'), status=get('school-status');
  const notes=get('shift-notes'), save=get('school-save');
  const sheet=get('sheet-name'), following=get('following-month'), include=get('include-following');
  const extraHours=get('following-hours'), extraShifts=get('following-shifts');
  let results=[], currentExams=[], nextExams=[];
  const sourceChoice=get('hours-choice'), hoursSource=get('hours-source');
  let available=null;
  const choices=new Map();
  const review=get('school-review'), reviewButton=get('school-review-toggle');
  const reimport=get('school-reimport');
  let excelLoaded=false;
  function setReview(open){
    review.hidden=!open;
    reviewButton.setAttribute('aria-expanded',String(open));
    reviewButton.textContent=open?'取り込み内容を閉じる':'取り込み内容を確認・編集';
  }
  reviewButton.onclick=()=>setReview(review.hidden);
  reimport.onclick=()=>{
    file.value='';
    file.click();
  };
  const editors=new Map();
  const currentMonth={grid:get('school-calendar'),date:get('school-selected-date'),fields:[hours,shifts]};
  const nextMonth={grid:get('following-calendar'),date:get('following-selected-date'),fields:[extraHours,extraShifts]};
  const calendarFor=field=>currentMonth.fields.includes(field)?currentMonth:nextMonth;

  function refreshCalendar(calendar){
    const {key,day,fields,cells}=calendar;
    if(!key)return;
    calendar.date.textContent=shiftDate(key,day)+' の取り込み内容';
    const byDay=new Map();
    const tutorIds=new Map(shiftTutors().map(tutor=>[shiftName(tutor.name),tutor.id]));
    function summaryFor(date){
      if(!byDay.has(date))byDay.set(date,{hours:[],shifts:{},pending:false});
      return byDay.get(date);
    }
    function collect(date,values,isShift){
      const summary=summaryFor(date);
      const [,nameOrOpen,startOrClose,end]=values;
      if(!isShift && nameOrOpen){
        const start=clockMinutes(nameOrOpen), close=clockMinutes(startOrClose);
        if(nameOrOpen==='休校')summary.hours.push({kind:'closed'});
        else if(startOrClose && Number.isFinite(start) && Number.isFinite(close) && start<close){
          summary.hours.push({kind:'custom',start,end:close});
        }
        return;
      }
      const id=tutorIds.get(shiftName(nameOrOpen));
      if(!id)return;
      if(startOrClose==='休み'){
        summary.shifts[id]=null;
        return;
      }
      try{
        const range=shiftRange(startOrClose,end);
        summary.shifts[id]=range;
        return range;
      }catch{return undefined;}
    }
    for(const [index,field] of fields.entries()){
      for(const [row,inputs] of editors.get(field)?.rows??[]){
        const date=Number(inputs[0].value);
        row.hidden=date!==day;
        const range=collect(date,inputs.map(input=>input.value.trim()),index===1);
        if(index===1){
          const weekday=new Date(shiftDate(key,date)+'T00:00:00Z').getUTCDay();
          const holiday=weekday===0 || weekday===6 || state.hoursByDate?.[shiftDate(key,date)]?.kind==='holiday';
          const hue=weekday===6?' saturday':weekday===0?' sunday':holiday?' holiday':' weekday';
          row.className=range?'import-working'+hue+(range[0]<720?' morning':' afternoon'):'';
        }
      }
      for(const control of choices.get(field)??[]){
        if(!control.select.value)summaryFor(control.day).pending=true;
        else if(control.select.value!=='skip')collect(control.day,control.select.value.split(','),index===1);
      }
    }
    for(const [index,{button,detail,staff,warning}] of cells.entries()){
      const date=index+1, info=byDay.get(date);
      const hours=info?.hours[0];
      const working=Object.values(info?.shifts??{}).filter(Boolean).length;
      const {weekday,holiday,warnings}=importStaffing(shiftDate(key,date),hours,info?.shifts);
      button.setAttribute('aria-pressed',String(date===day));
      detail.textContent=hours?.kind==='closed'?'休校':hours?format(hours.start)+'–'+format(hours.end):'';
      const review=info?.pending || info?.hours.length>1;
      const alerts=review?['要確認']:info && (hours || Object.keys(info.shifts).length)?warnings:[];
      button.className='import-day'+(weekday===6?' saturday':weekday===0?' sunday':holiday?' holiday':'')+
        (hours?.kind==='closed'?' is-closed':working?' has-work':'')+(alerts.length?' needs-review':'');
      staff.textContent=working?'勤務 '+working+'人':'';
      warning.textContent=alerts.join('・');
    }
  }
  function showCalendar(calendar,key){
    calendar.key=key;
    calendar.day=1;
    calendar.cells=[];
    calendar.grid.replaceChildren();
    calendar.date.textContent='';
    if(!key)return;
    for(const name of weekdayText){
      const label=document.createElement('b');
      label.textContent=name;
      calendar.grid.append(label);
    }
    for(let day=1;day<=monthLength(key);day++){
      const button=document.createElement('button'), number=document.createElement('strong');
      const detail=document.createElement('span'), staff=document.createElement('small'), warning=document.createElement('small');
      warning.className='import-warning';
      button.type='button';
      if(day===1)button.style.gridColumnStart=new Date(key+'-01T00:00:00').getDay()+1;
      number.textContent=String(day);
      button.append(number,detail,staff,warning);
      button.onclick=()=>{calendar.day=day;refreshCalendar(calendar);};
      calendar.cells.push({button,detail,staff,warning});
      calendar.grid.append(button);
    }
    refreshCalendar(calendar);
  }

  function editRows(field,rows,isShift){
    const labels=isShift?['日','先生名','出勤・休み','退勤']:['日','開校・休校','閉校'];
    const table=document.createElement('table');
    table.className='import-review-table';
    const caption=document.createElement('caption');
    caption.textContent=field.getAttribute('aria-label');
    const head=document.createElement('thead'), heading=document.createElement('tr');
    for(const label of [...labels,'操作']){
      const th=document.createElement('th');
      th.scope='col';
      th.textContent=label;
      heading.append(th);
    }
    head.append(heading);
    const body=document.createElement('tbody'), rowsByElement=new Map();
    const calendar=calendarFor(field);
    function addRow(values=[]){
      const row=document.createElement('tr');
      const fields=labels.map((label,index)=>{
        const cell=document.createElement('td'), input=document.createElement('input');
        input.type='text';
        input.value=String(values[index]??'');
        input.readOnly=index===0;
        input.oninput=()=>refreshCalendar(calendar);
        input.setAttribute('aria-label',label);
        cell.append(input);
        row.append(cell);
        return input;
      });
      const actions=document.createElement('td'), remove=document.createElement('button');
      remove.type='button';
      remove.textContent='除外';
      remove.onclick=()=>{rowsByElement.delete(row);row.remove();refreshCalendar(calendar);add.focus();};
      actions.append(remove);
      row.append(actions);
      rowsByElement.set(row,fields);
      body.append(row);
      return fields;
    }
    const add=document.createElement('button');
    add.type='button';
    add.textContent='行を追加';
    add.onclick=()=>{addRow([calendar.day])[1].focus();refreshCalendar(calendar);};
    for(const row of rows)addRow(row);
    table.append(caption,head,body);
    field.replaceChildren(table,add);
    editors.set(field,{rows:rowsByElement,serialize:()=>Array.from(rowsByElement.values(),fields=>{
      const values=fields.map(input=>input.value.trim());
      while(values.length && !values.at(-1))values.pop();
      if(values.some(value=>/[,，]/u.test(value)))throw Error('各欄には値を1つずつ入力してください。');
      return values.length===1?'':values.join(',');
    }).join('\n')});
  }
  function clearChoices(){
    choices.clear();
    get('school-conflicts').replaceChildren();
    get('following-conflicts').replaceChildren();
  }
  function fill(rows,field,key,box,isShift){
    const {unique,conflicts,merged}=mergeSchoolRows(rows,isShift);
    editRows(field,unique,isShift);
    if(merged || conflicts.length){
      const info=document.createElement('p');
      info.textContent=(isShift?'勤務':'校舎予定')+'　同じ内容を'+merged+'件統合しました。'+
        (conflicts.length?'内容が異なる'+conflicts.length+'件は下で選択してください。':'');
      box.append(info);
    }
    const controls=[];
    for(const options of conflicts){
      const first=options[0].row;
      const title=shiftDate(key,first[0])+' '+(isShift?first[1]:'校舎予定');
      const label=document.createElement('label'), select=document.createElement('select');
      label.textContent=title;
      select.add(new Option('保存する内容を選択',''));
      for(const {row,sources} of options){
        select.add(new Option(row.slice(isShift?2:1).join('〜')+'（'+sources.join('、')+'）',row.join(',')));
      }
      select.add(new Option('この項目を除外（下欄で手入力も可）','skip'));
      label.append(select);
      box.append(label);
      select.onchange=()=>refreshCalendar(calendarFor(field));
      controls.push({title,select,day:Number(first[0])});
    }
    choices.set(field,controls);
    return unique;
  }
  function resolved(field){
    const lines=[editors.get(field)?.serialize()??''];
    for(const {title,select} of choices.get(field)||[]){
      if(!select.value){select.focus();throw Error(title+' の内容を選択してください。');}
      if(select.value!=='skip')lines.push(select.value);
    }
    return lines.join('\n');
  }
  let generation=0;
  function clearPreview(){
    clearChoices();
    available=null;
    sourceChoice.hidden=true;
    hoursSource.value='シフト';
    setReview(false);
    excelLoaded=false;
    reimport.hidden=true;
    for(const [field,isShift] of [[hours,false],[shifts,true],[extraHours,false],[extraShifts,true]])editRows(field,[],isShift);
    showCalendar(currentMonth,target.value);
    showCalendar(nextMonth,'');
    status.textContent=notes.textContent='';
    include.checked=false;
    following.hidden=true;
    get('sheet-choice').hidden=true;
    sheet.replaceChildren(new Option('全シート','all'));
    results=[];
    currentExams=[];
    nextExams=[];
    get('school-exams').replaceChildren();
    get('following-exams').replaceChildren();
  }
  function preview(){
    let selected=sheet.value==='all'?results:[results[Number(sheet.value)]];
    if(available){
      const actual=results[0], differences=[];
      function combine(a,b,period){
        const hours=a.hours.map(row=>{
          const alt=b.hours.find(other=>other[0]===row[0]);
          if(alt && alt.join()!==row.join()){
            differences.push(Number(period.slice(-2))+'/'+row[0]);
            if(hoursSource.value==='勤務可能')return alt;
          }
          return row;
        });
        return {...a,hours};
      }
      selected=[{...combine(actual,available,target.value),
        following:combine(actual.following,available.following,followingMonth(target.value))}];
      sourceChoice.hidden=!differences.length;
      get('hours-diff').textContent='両シートで開閉校時間が異なる日　'+differences.join('、')+'。参照元を変更すると入力欄を読み直します。';
    }
    clearChoices();
    const box=get('school-conflicts'), extra=get('following-conflicts'), next=followingMonth(target.value);
    const entries=fill(selected.flatMap(r=>r.hours),hours,target.value,box,false);
    const staff=fill(selected.flatMap(r=>r.shifts),shifts,target.value,box,true);
    const nextHours=selected.flatMap(r=>r.following.hours), nextStaff=selected.flatMap(r=>r.following.shifts);
    fill(nextHours,extraHours,next,extra,false);
    fill(nextStaff,extraShifts,next,extra,true);
    include.checked=false;
    currentExams=[...new Map(selected.flatMap(r=>r.exams).map(exam=>[exam.id,exam])).values()];
    nextExams=[...new Map(selected.flatMap(r=>r.following.exams).map(exam=>[exam.id,exam])).values()];
    for(const [id,exams] of [['school-exams',currentExams],['following-exams',nextExams]]){
      const root=get(id);
      root.replaceChildren();
      if(exams.length){
        const list=document.createElement('ul');
        for(const exam of exams){
          const item=document.createElement('li');
          item.textContent=exam.date+' '+exam.title;
          list.append(item);
        }
        root.append(list);
      }
    }
    following.hidden=!nextHours.length && !nextStaff.length && !nextExams.length;
    showCalendar(currentMonth,target.value);
    showCalendar(nextMonth,following.hidden?'':next);
    const [year,month]=followingMonth(target.value).split('-');
    const days=new Set([...nextHours,...nextStaff].map(row=>Number(row[0])));
    for(const exam of nextExams)days.add(Number(exam.date.slice(-2)));
    get('following-label').textContent=year+'年'+Number(month)+'月分（'+days.size+'日分）も一緒に保存する';
    notes.textContent=[...new Set(selected.flatMap(r=>r.notes))].join(' ');
    status.textContent=entries.length||staff.length||currentExams.length||days.size||box.childElementCount?
      'Excelを読み込みました。取り込み内容を確認してから保存してください。':
      '対象月の予定を読み取れませんでした。「開校時間」「閉校時間」と、先生名の下の「出」「退」を確認してください。';
  }
  sheet.onchange=preview;
  hoursSource.onchange=preview;
  function reset(){
    generation++;
    file.value='';
    clearPreview();
    save.disabled=false;
  }
  get('school-import').onclick=()=>{
    target.value=target.value||nextSchoolMonth();
    reset();
    dialog.showModal();
  };
  get('school-close').onclick=()=>dialog.close();
  dialog.addEventListener('close',reset);
  target.onchange=reset;
  file.onchange=async()=>{
    const source=file.files[0],key=target.value;
    const request=++generation;
    clearPreview();
    if(!source || !key){save.disabled=false;return;}
    save.disabled=true;
    status.textContent='Excelを読み込み中…';
    try{
      const reader=await loadSchoolExcelReader();
      const workbook=reader.read(await source.arrayBuffer(),{cellDates:true});
      if(request!==generation)return;
      const visible=workbook.SheetNames.filter((name,i)=>!workbook.Workbook?.Sheets?.[i]?.Hidden && !/イメージ|サンプル|記入例/.test(name));
      const paired=visible.includes('シフト') && visible.includes('勤務可能');
      for(const name of paired?['シフト','勤務可能']:visible){
        const rows=schoolWorkbookRows(reader,workbook.Sheets[name]);
        const ref=workbook.Sheets[name]['!ref'];
        const result=readSchoolSheet(rows,key,paired && name==='勤務可能'?[]:shiftTutors(),name,ref?reader.utils.decode_range(ref).s.r+1:1);
        if(paired && name==='勤務可能'){available=result;continue;}
        if(result.hours.length || result.shifts.length || result.exams.length || result.following.hours.length || result.following.shifts.length || result.following.exams.length)
          sheet.add(new Option(name,String(results.length)));
        results.push(result);
      }
      get('sheet-choice').hidden=sheet.options.length<=2;
      preview();
      excelLoaded=true;
      reimport.hidden=false;
    }catch{if(request===generation)status.textContent='Excelの形式と通信状態を確認してください。';}
    finally{if(request===generation)save.disabled=false;}
  };
  get('school-form').onsubmit=async event=>{
    event.preventDefault();
    if(save.disabled)return;
    if(review.hidden){
      setReview(true);
      status.textContent='反映する内容を確認し、必要に応じて修正してから保存してください。';
      reviewButton.focus();
      return;
    }
    const key=target.value;
    try{
      const entries=parseSchoolHours(resolved(hours),key);
      const changes=parseShiftPreview(resolved(shifts),key);
      let period=key;
      const exams=[...currentExams];
      if(!following.hidden && include.checked){
        const next=followingMonth(key);
        Object.assign(entries,parseSchoolHours(resolved(extraHours),next));
        changes.push(...parseShiftPreview(resolved(extraShifts),next));
        period+='・'+next;
        exams.push(...nextExams);
      }
      if(!Object.keys(entries).length && !changes.length && !exams.length)throw Error('取り込む内容を入力してください。');
      const updated=changes.filter(({date,id,value})=>{
        const previous=shiftFor(date,id);
        return previous!==undefined && JSON.stringify(previous)!==JSON.stringify(value);
      });
      const updatedHours=Object.entries(entries).filter(([date,next])=>{
        const previous=state.hoursByDate?.[date];
        return previous && (previous.kind!==next.kind || previous.start!==next.start || previous.end!==next.end);
      }).map(([date])=>date);
      const listDates=dates=>[...new Set(dates)].sort().join('、');
      const overwrite=[
        updatedHours.length && '開閉校・休校（'+updatedHours.length+'日） '+listDates(updatedHours),
        updated.length && '勤務（'+updated.length+'件） '+listDates(updated.map(({date})=>date))
      ].filter(Boolean).join('\n');
      const shiftsByDay=new Map();
      for(const {date,id,value} of changes){
        if(!shiftsByDay.has(date))shiftsByDay.set(date,{});
        shiftsByDay.get(date)[id]=value;
      }
      const affected=[...new Set([...Object.keys(entries),...shiftsByDay.keys()])].sort();
      const warnings=affected.flatMap(date=>{
        const {warnings}=importStaffing(date,entries[date],shiftsByDay.get(date));
        return warnings.length?[date+' '+warnings.join('・')]:[];
      });
      if(excelLoaded || overwrite || warnings.length){
        const summary=period+' の内容を共有予定表に反映しますか？';
        const skipped=notes.textContent?'\n\n除外された項目は取り込み画面で確認できます。':'';
        const staffing=warnings.length?'\n\n勤務人数の警告\n'+warnings.join('\n'):'';
        if(!confirm(summary+(overwrite?'\n\n上書きされる日付\n'+overwrite:'')+staffing+skipped))return;
      }
      save.disabled=true;
      await saveShifts(entries,changes,exams);
      month=new Date(key+'-01T00:00:00');
      todayView=false;
      showTutor(null);
      dialog.close();
    }catch(error){status.textContent=error.message;}
    finally{save.disabled=false;}
  };
}

