function initPortfolioDemo(){
  const key='portfolio-mendan-v1';
  const now=Date.now();
  const date=localDate();
  const people=[
    ...Array.from({length:5},(_,i)=>({id:'demo-'+i,tutor:String(i+1),name:'サンプル生徒 '+String.fromCharCode(65+i),kind:i===1?'guest':'regular'}))
  ];
  const roster=people;
  const events=roster.slice(0,4).map((student,i)=>({
    id:'demo-meeting-'+i,studentId:student.id,tutor:student.tutor,student:student.name,
    kind:student.kind,date,round:1,start:1020+i*30,duration:30,status:i===0?'completed':'confirmed'
  }));
  const shifts=Object.fromEntries(Array.from({length:daysInMonth()},(_,i)=>[
    dateKey(i+1),Object.fromEntries(roster.map(({tutor})=>[tutor,i%3===0 && dateKey(i+1)!==date?null:[1020,1320]]))
  ]));
  const defaults={...state,events,roster,shiftsByDate:shifts,hoursByDate:{[date]:{kind:'custom',start:840,end:1320}}};
  const seed={schedule:{revision:1,payload:JSON.stringify(defaults)},operationLogs:{
    example:{action:'meetingAdded',at:now-90000,account:'デモ利用者'}
  },operationalDiagnostics:{
    sample1:{kind:'syncDisconnected',occurredAt:now-240000,receivedAt:now-180000},
    sample2:{kind:'syncReconnected',occurredAt:now-180000,receivedAt:now-180000},
    sample3:{kind:'calendarFailed',occurredAt:now-120000,receivedAt:now-120000},
    sample4:{kind:'saveOk',occurredAt:now-90000,receivedAt:now-90000,elapsedMs:240}
  }};
  let memory=readDiagnosticStorage(key)??seed;
  function current(){return readDiagnosticStorage(key)??memory;}
  function save(data){memory=data;writeDiagnosticStorage(key,data);}
  const db={
    ref:(_,path)=>path,
    serverTimestamp:()=>Date.now(),
    async set(path,value){
      const [collection,id]=path.split('/');
      const data=current();
      data[collection][id]=value;
      save(data);
    },
    orderByChild:field=>field,
    limitToLast:count=>count,
    query:(path,field,count)=>({path,field,count}),
    async get({path,field,count}){
      const rows=Object.values(current()[path]).sort((a,b)=>a[field]-b[field]).slice(-count);
      return {forEach:visit=>rows.forEach(row=>visit({val:()=>row}))};
    },
    async runTransaction(_,update){
      const data=current(),next=update(data.schedule);
      if(!next)return {committed:false};
      data.schedule=next;
      save(data);
      return {committed:true,snapshot:{val:()=>next}};
    }
  };
  logConnection={auth:{currentUser:{uid:logOwnerUid,email:'デモ利用者'}},db};
  shared.sdk=db;
  shared.online=true;
  save(memory);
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
