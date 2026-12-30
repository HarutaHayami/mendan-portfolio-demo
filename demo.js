function initPortfolioDemo(){
  const key='portfolio-mendan-v1';
  const now=Date.now();
  const date=localDate();
  const pastDate=days=>new Date(Date.parse(date+'T00:00:00Z')-days*86400000).toISOString().slice(0,10);
  const roster=Array.from({length:14},(_,i)=>({
    id:'demo-'+i,tutor:i<5?String(i+1):'1',
    name:'サンプル生徒 '+String.fromCharCode(65+i),kind:i===1?'guest':'regular'
  }));
  const events=roster.slice(0,4).map((student,i)=>({
    id:'demo-meeting-'+i,studentId:student.id,tutor:student.tutor,student:student.name,
    kind:student.kind,date,start:1020+i*30,duration:30,status:i===0?'completed':'confirmed',
    result:i===0?'次回までに学習計画を見直す。':''
  }));
  for(const [index,daysBack] of [[0,7],[4,21]]){
    const student=roster[index], past=pastDate(daysBack);
    events.push({id:'demo-past-'+index,studentId:student.id,tutor:student.tutor,student:student.name,
      kind:student.kind,date:past,
      start:1080,duration:30,status:'completed',result:'前回の学習計画と進捗を確認。'});
  }
  const sameMonthPast=days=>dateKey(Math.max(1,Number(date.slice(-2))-days));
  const additional=[
    [1,sameMonthPast(8),1020,'completed','苦手分野の復習を終え、次回の学習方針を確認。'],
    [2,sameMonthPast(3),1110,'completed','模試の結果を振り返り、次回までの目標を決定。'],
    [5,sameMonthPast(13),1050,'completed','次回までに英単語を毎日復習する。'],
    [5,date,1200,'confirmed',''],
    [6,sameMonthPast(2),1020,'absenceNotice',''],
    [7,sameMonthPast(5),1140,'completed','数学の演習計画を見直した。'],
    [8,date,1170,'tentative',''],
    [9,sameMonthPast(10),1050,'completed','解き直しの進捗を確認。']
  ];
  for(const [index,meetingDate,start,status,result] of additional){
    const student=roster[index];
    if(meetingDate===date && status!=='confirmed' && status!=='tentative')continue;
    events.push({id:'demo-extra-'+index+'-'+status,studentId:student.id,tutor:student.tutor,
      student:student.name,kind:student.kind,date:meetingDate,start,duration:30,status,result});
  }
  events.sort((a,b)=>a.date.localeCompare(b.date) || a.start-b.start);
  const roundsByStudentMonth=new Map();
  for(const event of events){
    const studentMonth=event.studentId+':'+event.date.slice(0,7);
    event.round=(roundsByStudentMonth.get(studentMonth)??0)+1;
    roundsByStudentMonth.set(studentMonth,event.round);
  }
  const shifts=Object.fromEntries(Array.from({length:daysInMonth()},(_,i)=>[
    dateKey(i+1),Object.fromEntries(tutors.map(({id})=>[id,i%3===0 && dateKey(i+1)!==date?null:[1020,1260]]))
  ]));
  const schoolEvents=[
    {id:'demo-exam',source:'manual',kind:'exam',date,title:'共通テスト本番レベル模試',time:'10:00'},
    {id:'demo-school-hr',source:'manual',kind:'hr',date,title:'新学期ガイダンス',time:'18:00'}
  ];
  const defaults={...state,events,roster,schoolEvents,shiftsByDate:shifts,
    hoursByDate:{[date]:{kind:'custom',start:840,end:1320}}};
  const seed={fixtureVersion:3,schedule:{revision:1,payload:JSON.stringify(defaults)},operationLogs:{
    example:{action:'meetingAdded',at:now-90000,account:'デモ利用者'}
  },operationalDiagnostics:{
    sample1:{kind:'syncDisconnected',occurredAt:now-240000,receivedAt:now-180000},
    sample2:{kind:'syncReconnected',occurredAt:now-180000,receivedAt:now-180000},
    sample3:{kind:'calendarFailed',occurredAt:now-120000,receivedAt:now-120000},
    sample4:{kind:'saveOk',occurredAt:now-90000,receivedAt:now-90000,elapsedMs:240}
  }};
  const stored=readDiagnosticStorage(key);
  let memory=stored && (stored.fixtureVersion===seed.fixtureVersion || stored.schedule.revision>1)?stored:seed;
  function current(){return readDiagnosticStorage(key)??memory;}
  function save(data){memory=data;writeDiagnosticStorage(key,data);}
  const withStoreLock=operation=>navigator.locks?.request(key,operation)??operation();
  const db={
    ref:(_,path)=>path,
    serverTimestamp:()=>Date.now(),
    async set(path,value){
      return withStoreLock(()=>{
        const [collection,id]=path.split('/');
        const data=current();
        data[collection][id]=value;
        save(data);
      });
    },
    orderByChild:field=>field,
    limitToLast:count=>count,
    query:(path,field,count)=>({path,field,count}),
    async get({path,field,count}){
      const rows=Object.values(current()[path]).sort((a,b)=>a[field]-b[field]).slice(-count);
      return {forEach:visit=>rows.forEach(row=>visit({val:()=>row}))};
    },
    async runTransaction(_,update){
      return withStoreLock(()=>{
        const data=current(),next=update(data.schedule);
        if(!next)return {committed:false,snapshot:{val:()=>data.schedule}};
        data.schedule=next;
        save(data);
        return {committed:true,snapshot:{val:()=>next}};
      });
    }
  };
  logConnection={auth:{currentUser:{uid:logOwnerUid,email:'デモ利用者'}},db};
  shared.sdk=db;
  shared.online=true;
  if(memory===seed)save(memory);
  setupDemoCalendar();
  applyShared(memory.schedule);
  get('log-open').hidden=false;
  note.textContent='運用ログの初期表示にはサンプルを含みます。';
  const indicator=get('demo-indicator'),toggle=get('demo-network');
  toggle.onclick=()=>{
    shared.online=!shared.online;
    queueDiagnostic(shared.online?'syncReconnected':'syncDisconnected');
    toggle.textContent=shared.online?'接続断を再現':'接続を復旧';
    indicator.textContent=shared.online?'デモ接続中':'接続断をシミュレーション中';
  };
  get('demo-reset').onclick=()=>{
    if(!confirm('このブラウザーのデモデータを初期化しますか？'))return;
    localStorage.removeItem(key);
    localStorage.removeItem(diagnosticKey);
    location.reload();
  };
  window.addEventListener('storage',event=>{
    if(event.key===key && event.newValue)applyShared(JSON.parse(event.newValue).schedule);
  });
}
let demoCalendarConnected=false;

function refreshCalendarButton(){
  const toggle=document.getElementById('demo-calendar-toggle');
  if(!toggle)return;
  const pending=state.events.filter(event=>event.calendarPending && !isAbsence(event)).length+
    (state.calendarDeletes??[]).length;
  toggle.textContent=demoCalendarConnected?'デモカレンダーを切断':'デモカレンダーに接続';
  get('demo-calendar-status').textContent=(demoCalendarConnected?'接続中':'未接続')+' · '+pending+'件が反映待ち';
  get('demo-calendar-retry').hidden=!demoCalendarConnected || pending===0;
}

async function applyDemoCalendar(events,deletedIds){
  if(!demoCalendarConnected){
    note.textContent='予定表に保存しました。デモカレンダーに接続すると反映を試せます。';
    return false;
  }
  const ids=new Set(events.map(event=>event.id));
  const deleted=new Set(deletedIds);
  const calendar={...state.demoCalendar};
  for(const event of events){
    calendar[event.id]={
      title:calendarMeetingTitle(event),date:event.date,start:event.start,
      duration:event.duration,color:tutorColorId(actualTutor(event))
    };
  }
  for(const id of deleted)delete calendar[id];
  try{
    await persist({...state,demoCalendar:calendar,
      events:state.events.map(event=>ids.has(event.id)?{...event,calendarPending:false}:event),
      calendarDeletes:(state.calendarDeletes??[]).filter(id=>!deleted.has(id))});
    note.textContent='デモカレンダーに反映しました。';
    return true;
  }catch(error){
    queueDiagnostic('calendarFailed');
    note.textContent='デモカレンダーに反映できませんでした。接続を確認して再試行してください。';
    return false;
  }
}

async function deleteCalendarMeeting(id){
  return applyDemoCalendar([],[id]);
}

async function registerMeeting(id,manual=false){
  const event=state.events.find(item=>item.id===id);
  if(!event || isAbsence(event) || (!manual && !event.calendarPending))return true;
  return applyDemoCalendar([event],[]);
}

function setupDemoCalendar(){
  const toolbar=node('div');
  toolbar.id='demo-calendar-controls';
  const toggle=button('',async()=>{
    demoCalendarConnected=!demoCalendarConnected;
    refreshCalendarButton();
    if(demoCalendarConnected)await retry();
  });
  toggle.id='demo-calendar-toggle';
  const status=node('span');
  status.id='demo-calendar-status';
  status.setAttribute('role','status');
  const retryButton=button('デモカレンダーの反映を再試行',retry);
  retryButton.id='demo-calendar-retry';
  toolbar.append(toggle,status,retryButton);
  note.after(toolbar);
  refreshCalendarButton();

  async function retry(){
    const events=state.events.filter(event=>event.calendarPending && !isAbsence(event));
    const deleted=state.calendarDeletes??[];
    if(events.length || deleted.length)await applyDemoCalendar(events,deleted);
  }

  get('school-event-calendars').onclick=()=>{
    get('school-event-calendar').replaceChildren(new Option('サンプル校舎カレンダー','sample'));
    get('school-event-source').hidden=false;
    get('school-events-status').textContent='';
  };
  get('school-event-import').onclick=async()=>{
    const event={id:'demo-hr:'+dateKey(1).slice(0,7),source:'demo-calendar',kind:'hr',
      date:dateKey(Math.min(18,daysInMonth())),title:'進路ガイダンス HR',time:'19:00'};
    if(!confirm(schoolEventLabel(event)+' を取り込みますか？（'+event.date+'）'))return;
    try{
      await persist({...state,schoolEvents:mergeSchoolEvents(state.schoolEvents??[],[event])},'schoolHoursSaved');
      renderSchoolEvents();
      get('school-events-status').textContent='サンプルカレンダーからHRを取り込みました。';
    }catch(error){get('school-events-status').textContent=error.message;}
  };
}
