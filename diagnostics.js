const diagnosticKey='mendan-diagnostics-v1';
const diagnosticLabels={
  saveOk:'保存成功',
  saveOffline:'未接続のため保存できず',
  saveConflict:'同時編集による保存競合',
  saveFailed:'予定表の保存エラー',
  operationLogFailed:'操作履歴の記録エラー',
  syncDisconnected:'Firebase接続断',
  syncReconnected:'Firebase再接続',
  syncFailed:'予定表の同期エラー',
  calendarFailed:'Googleカレンダー反映エラー',
  calendarConnectFailed:'Googleカレンダー接続エラー'
};
function readDiagnosticStorage(key){
  try{return JSON.parse(localStorage.getItem(key));}catch{return null;}
}
function writeDiagnosticStorage(key,value){
  try{localStorage.setItem(key,JSON.stringify(value));}catch{}
}
const storedDiagnostics=readDiagnosticStorage(diagnosticKey);
let diagnosticQueue=Array.isArray(storedDiagnostics)?storedDiagnostics:[];
let flushingDiagnostics=false;
function queueDiagnostic(kind,elapsed=0){
  const user=logConnection?.auth.currentUser;
  if(!user)return;
  diagnosticQueue.push({
    id:crypto.randomUUID(),uid:user.uid,kind,occurredAt:Date.now(),
    elapsedMs:Math.max(0,Math.min(300000,Math.round(elapsed)))
  });
  diagnosticQueue=diagnosticQueue.slice(-40);
  writeDiagnosticStorage(diagnosticKey,diagnosticQueue);
  void flushDiagnostics();
}
async function flushDiagnostics(){
  const user=logConnection?.auth.currentUser;
  if(!user || !shared.online || flushingDiagnostics)return;
  flushingDiagnostics=true;
  const {auth,db,database}=logConnection;
  try{
    while(shared.online && auth.currentUser?.uid===user.uid){
      const row=diagnosticQueue.find(entry=>entry.uid===user.uid);
      if(!row)break;
      try{
        await db.set(db.ref(database,'operationalDiagnostics/'+row.id),{
          uid:row.uid,kind:row.kind,occurredAt:row.occurredAt,
          elapsedMs:row.elapsedMs,receivedAt:db.serverTimestamp()
        });
      }catch{
        break;
      }
      diagnosticQueue=diagnosticQueue.filter(entry=>entry.id!==row.id);
      writeDiagnosticStorage(diagnosticKey,diagnosticQueue);
    }
  }finally{flushingDiagnostics=false;}
}
function rememberSignInFailure(){
  const key=diagnosticKey+'-sign-in';
  const recent=readDiagnosticStorage(key);
  const cutoff=Date.now()-86400000;
  const times=Array.isArray(recent)?recent.filter(t=>t>cutoff):[];
  writeDiagnosticStorage(key,[...times,Date.now()].slice(-100));
}
async function renderDiagnostics(mode,status,list){
  const {db,database}=logConnection;
  const snapshot=await db.get(db.query(db.ref(database,'operationalDiagnostics'),db.orderByChild('receivedAt'),db.limitToLast(200)));
  if(get('log-mode').value!==mode)return;
  const entries=[];
  snapshot.forEach(child=>{entries.push(child.val());});
  if(mode==='errors'){
    const errors=entries.filter(row=>row.kind!=='saveOk').reverse().slice(0,50);
    for(const row of errors)list.append(node('li',logDateFormat.format(row.occurredAt)+'　'+diagnosticLabels[row.kind]));
    status.textContent=errors.length?'直近の運用記録から '+errors.length+'件':'記録されたエラー・接続イベントはありません。';
    return;
  }
  const cutoff=Date.now()-86400000;
  const recent=entries.filter(row=>row.receivedAt>=cutoff);
  const saves=recent.filter(row=>row.kind==='saveOk').map(row=>row.elapsedMs).sort((a,b)=>a-b);
  const percentile=saves[Math.ceil(.95*saves.length)-1];
  const signIn=readDiagnosticStorage(diagnosticKey+'-sign-in');
  const failures=Array.isArray(signIn)?signIn.filter(t=>t>=cutoff).length:0;
  const lines=[
    '保存成功　'+saves.length+'件',
    '保存失敗・競合　'+recent.filter(row=>['saveOffline','saveConflict','saveFailed'].includes(row.kind)).length+'件',
    '保存時間の95パーセンタイル　'+(percentile===undefined?'計測なし':percentile+' ms'),
    'Firebase接続断　'+recent.filter(row=>row.kind==='syncDisconnected').length+'件',
    'カレンダー関連エラー　'+recent.filter(row=>['calendarFailed','calendarConnectFailed'].includes(row.kind)).length+'件',
    'このブラウザーで記録した共有予定表へのログイン・接続失敗　'+failures+'件（最大100件）'
  ];
  for(const line of lines)list.append(node('li',line));
  status.textContent='過去24時間の受信分（直近最大200件）。ログイン・接続失敗はこのブラウザーの集計です。';
}
