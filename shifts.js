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
  const events=state.events.filter(e=>e.id!==editingId && e.date===date);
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
  function turn(offset){
    const next=new Date(year,number-1+offset,1);
    editorMonth=next.getFullYear()+'-'+String(next.getMonth()+1).padStart(2,'0');
    fields.day.value='';
    fields.start.value='';
    populateTimes();
  }
  const prev=button('‹',()=>turn(-1)), next=button('›',()=>turn(1));
  prev.setAttribute('aria-label','勤務の前月');
  next.setAttribute('aria-label','勤務の翌月');
  heading.append(node('strong',tutor.name+'の勤務'),prev,node('b',year+'年'+number+'月'),next);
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
    dayButton.title=date+'　'+(closed?'休校':shiftLabel(shift))+'　面談'+count+'件';
    dayButton.setAttribute('aria-label',dayButton.title);
    dayButton.append(node('small',closed?'休校':shift?count+'件':''));
    grid.append(dayButton);
  }
  root.append(grid,node('p',known?'緑 空きあり　橙 要確認　赤 空きなし':'今月の勤務は未設定です。日付を選ぶと面談可能時間が表示されます。','shift-key'));
  if(!selectedDate)return;
  const selectedShift=shiftFor(selectedDate,id);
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
    stampUndo=[];
    render();
  };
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
async function saveShifts(hours,changes){
  const shiftsByDate={...state.shiftsByDate};
  for(const {date,id,value} of changes){
    const row={...shiftsByDate[date]};
    if(value===undefined)delete row[id];
    else row[id]=value;
    if(Object.keys(row).length)shiftsByDate[date]=row;
    else delete shiftsByDate[date];
  }
  await persist({...state,shiftsByDate,hoursByDate:{...state.hoursByDate,...hours}},'shiftsSaved');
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
  const current={hours:[],shifts:[]}, following={hours:[],shifts:[]}, notes=new Set();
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
function setupShiftImport(){
  const dialog=get('school-dialog'), target=get('school-month'), file=get('school-file');
  const hours=get('school-preview'), shifts=get('shift-preview'), status=get('school-status');
  const notes=get('shift-notes'), save=get('school-save');
  const sheet=get('sheet-name'), following=get('following-month'), include=get('include-following');
  const extraHours=get('following-hours'), extraShifts=get('following-shifts');
  let results=[];
  const sourceChoice=get('hours-choice'), hoursSource=get('hours-source');
  let available=null;
  const choices=new Map();
  function clearChoices(){
    choices.clear();
    get('school-conflicts').replaceChildren();
    get('following-conflicts').replaceChildren();
  }
  function fill(rows,field,key,box,isShift){
    const {unique,conflicts,merged}=mergeSchoolRows(rows,isShift);
    field.value=unique.map(row=>row.join(',')).join('\n');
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
      controls.push({title,select});
    }
    choices.set(field,controls);
    return unique;
  }
  function resolved(field){
    const lines=[field.value];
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
    hours.value=shifts.value=extraHours.value=extraShifts.value=status.textContent=notes.textContent='';
    include.checked=false;
    following.hidden=true;
    get('sheet-choice').hidden=true;
    sheet.replaceChildren(new Option('全シート','all'));
    results=[];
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
    following.hidden=!nextHours.length && !nextStaff.length;
    const [year,month]=followingMonth(target.value).split('-');
    const days=[...new Set([...nextHours,...nextStaff].map(row=>row[0]))];
    get('following-label').textContent=year+'年'+Number(month)+'月分（'+days.length+'日分）も一緒に保存する';
    notes.textContent=[...new Set(selected.flatMap(r=>r.notes))].join(' ');
    const works=staff.filter(row=>row.length===4);
    status.textContent=entries.length||staff.length||days.length||box.childElementCount?
      target.value+' の入力欄（選択分を除く） 校舎予定 '+entries.length+'日、勤務 '+works.length+'件、休み '+(staff.length-works.length)+'件。全員の出退勤が空の日は勤務を更新しません。勤務記載日の空欄は休みです。':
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
    reset();
    target.value=nextSchoolMonth();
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
        if(result.hours.length || result.shifts.length || result.following.hours.length || result.following.shifts.length)
          sheet.add(new Option(name,String(results.length)));
        results.push(result);
      }
      get('sheet-choice').hidden=sheet.options.length<=2;
      preview();
    }catch{if(request===generation)status.textContent='Excelの形式と通信状態を確認してください。';}
    finally{if(request===generation)save.disabled=false;}
  };
  get('school-form').onsubmit=async event=>{
    event.preventDefault();
    if(save.disabled)return;
    const key=target.value;
    try{
      const entries=parseSchoolHours(resolved(hours),key);
      const changes=parseShiftPreview(resolved(shifts),key);
      let period=key;
      if(!following.hidden && include.checked){
        const next=followingMonth(key);
        Object.assign(entries,parseSchoolHours(resolved(extraHours),next));
        changes.push(...parseShiftPreview(resolved(extraShifts),next));
        period+='・'+next;
      }
      if(!Object.keys(entries).length && !changes.length)throw Error('取り込む内容を入力してください。');
      const updated=changes.filter(c=>shiftFor(c.date,c.id)!==undefined && JSON.stringify(shiftFor(c.date,c.id))!==JSON.stringify(c.value));
      const count=Object.keys(entries).filter(date=>state.hoursByDate?.[date]).length;
      if((count || updated.length) && !confirm(period+' の登録済みの校舎予定'+count+'日、勤務設定'+updated.length+'件を更新しますか？'))return;
      save.disabled=true;
      await saveShifts(entries,changes);
      month=new Date(key+'-01T00:00:00');
      todayView=false;
      showTutor(null);
      dialog.close();
    }catch(error){status.textContent=error.message;}
    finally{save.disabled=false;}
  };
}

