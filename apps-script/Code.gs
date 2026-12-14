/**
 * NYC holiday planner backend (Google Apps Script web app).
 *
 * Setup: see README.md. In Project Settings > Script properties, add:
 *   ADMIN_KEY    a long password only you know (unlocks your owner view)
 *   OWNER_EMAIL  where new-request emails go
 *   OWNER_NAME   optional, defaults to Vanessa
 *   SITE_URL     optional, your GitHub Pages address, linked in emails
 *
 * Data lives in this script's own properties; no spreadsheet needed.
 * Emails go out through your Gmail, so copies appear in your Sent folder.
 */

var DAYS = [[26,'Dec',6],[27,'Dec',0],[28,'Dec',1],[29,'Dec',2],[30,'Dec',3],[31,'Dec',4],[1,'Jan',5],[2,'Jan',6],[3,'Jan',0],[4,'Jan',1]];
var DOWL = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
var SLOTN = {bf:'breakfast', lu:'lunch', af:'afternoon', di:'dinner', dr:'late / drinks'};
var KEYS = (function(){var a=[];for(var i=0;i<10;i++){['bf','lu','af','di','dr'].forEach(function(s){a.push(i+s)})}return a})();
var LEGACY = {am:'lu', pm:'af', ev:'di'};
function normK(k){ k = String(k||''); var s = k.slice(1); return LEGACY[s] ? k[0]+LEGACY[s] : k; }
function ksOf(it){ var a = (it.ks && it.ks.length) ? it.ks : [it.k]; return a.map(normK).filter(function(k){return KEYS.indexOf(k)>=0}).sort(function(x,y){return KEYS.indexOf(x)-KEYS.indexOf(y)}); }
function actsOf(it){ return it.acts && it.acts.length ? it.acts : (it.act ? [it.act] : []); }
var IDRE = /^[a-z0-9]{6,32}$/;
var STATES = ['pending','confirmed','declined'];

function props(){ return PropertiesService.getScriptProperties(); }
function cfg(k, d){ var v = props().getProperty(k); return v == null || v === '' ? d : v; }
function str(v, n){ return String(v == null ? '' : v).slice(0, n); }
function defAvail(k){ return /^9(bf|lu|af|dr)$/.test(k) ? 'busy' : 'free'; }
function newId(){ return Utilities.getUuid().replace(/-/g,'').slice(0,20); }
function longLabel(k){ var i=+k[0], s=k.slice(1), d=DAYS[i]; return DOWL[d[2]]+', '+d[1]+' '+d[0]+' ('+SLOTN[s]+')'; }
function whenText(it){ var ks = ksOf(it); if (!ks.length) return ''; var i=+ks[0][0], d=DAYS[i], a=SLOTN[ks[0].slice(1)], b=SLOTN[ks[ks.length-1].slice(1)]; return DOWL[d[2]]+', '+d[1]+' '+d[0]+' ('+(ks.length>1 ? a+' through '+b : a)+')'; }

function load(){
  var all = props().getProperties(), d = {items:{}, avail:{}, ideas:{}};
  Object.keys(all).forEach(function(k){
    try{
      if (k.indexOf('item:') === 0) d.items[k.slice(5)] = JSON.parse(all[k]);
      else if (k.indexOf('av:') === 0) d.avail[normK(k.slice(3))] = all[k];
      else if (k.indexOf('idea:') === 0) d.ideas[k.slice(5)] = JSON.parse(all[k]);
    }catch(e){}
  });
  return d;
}
function av(d,k){ return d.avail[k] || defAvail(k); }
function isLive(it){ return it.s !== 'declined'; }
function blocks(it){ return it.kind === 'act' || (isLive(it) && (it.kind !== 'invite' || it.s === 'confirmed')); }
function isBlocked(d,k){ if (av(d,k) === 'busy') return true; for (var id in d.items){ var it=d.items[id]; if (ksOf(it).indexOf(k) >= 0 && blocks(it)) return true; } return false; }
function takenIdeas(d){ var t=[]; for (var id in d.items){ var it=d.items[id]; if (isLive(it)) actsOf(it).forEach(function(a){ t.push(a); }); } return t; }

/* What anyone with the link may see: no names, no notes. */
function publicState(d){
  var ideas = Object.keys(d.ideas).map(function(id){ var x=d.ideas[id]; return {id:id,name:x.name,where:x.where,when:x.when,why:x.why,t:x.t}; });
  return { v:2, blocked: KEYS.filter(function(k){return isBlocked(d,k)}), busy: KEYS.filter(function(k){return av(d,k)==='busy'}), taken: takenIdeas(d), ideas: ideas };
}
function out(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function doGet(e){
  var d = load(), p = (e && e.parameter) || {}, res = {ok:true};
  var pub = publicState(d); for (var k in pub) res[k] = pub[k];
  if (p.action === 'mine'){
    res.mine = {};
    String(p.ids||'').split(',').slice(0,30).forEach(function(id){
      if (IDRE.test(id) && d.items[id]) { var it = d.items[id]; res.mine[id] = {k:ksOf(it)[0],ks:ksOf(it),acts:actsOf(it),kind:it.kind,what:it.what,who:it.who,time:it.time,where:it.where,note:it.note,s:it.s,t:it.t}; }
    });
  }
  return out(res);
}

function doPost(e){
  var b; try { b = JSON.parse(e.postData.contents); } catch(x){ return out({ok:false,error:'bad request'}); }
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try { return out(handle(b)); } finally { lock.releaseLock(); }
}

function isAdmin(b){ var k = cfg('ADMIN_KEY',''); return k.length >= 6 && b.key === k; }

function handle(b){
  var d = load(), pr = props();
  if (b.action === 'request'){
    var r = b.rec || {};
    var ks = (Array.isArray(r.ks) && r.ks.length ? r.ks : [r.k]).slice(0,5).map(function(x){return normK(str(x,4))});
    if (!ks.length || ks.some(function(x){return KEYS.indexOf(x) < 0})) return {ok:false,error:'bad slot'};
    if (ks.some(function(x){return x[0] !== ks[0][0]})) return {ok:false,error:'bad slot'};
    ks = ks.filter(function(x,i){return ks.indexOf(x) === i}).sort(function(x,y){return KEYS.indexOf(x)-KEYS.indexOf(y)});
    var k = ks[0];
    var kind = r.kind === 'invite' ? 'invite' : 'book';
    var who = str(r.who,40).trim(), what = str(r.what,80).trim();
    if (!who || !what) return {ok:false,error:'missing'};
    if (kind === 'book' && ks.some(function(x){return isBlocked(d,x)})) return {ok:false,error:'taken'};
    var acts = (Array.isArray(r.acts) ? r.acts : (r.act ? [r.act] : [])).slice(0,6).map(function(x){return str(x,40)}).filter(Boolean);
    var tk = takenIdeas(d); if (acts.some(function(a){return tk.indexOf(a) >= 0})) return {ok:false,error:'idea_taken'};
    var email = str(r.email,120).trim(); if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) email = '';
    var rec = {k:k,ks:ks,kind:kind,who:who,what:what,note:str(r.note,300),time:str(r.time,40),where:str(r.where,100),email:email,acts:acts,s:'pending',t:Date.now()};
    var id = newId(); pr.setProperty('item:'+id, JSON.stringify(rec)); notifyOwner(rec, false);
    return {ok:true,id:id};
  }
  if (b.action === 'cancel'){
    var cid = str(b.id,32), c = d.items[cid];
    if (!IDRE.test(cid) || !c || c.kind === 'act') return {ok:false};
    pr.deleteProperty('item:'+cid); if (c.s !== 'declined') notifyOwner(c, true);
    return {ok:true};
  }
  if (!isAdmin(b)) return {ok:false,error:'not allowed'};
  if (b.action === 'test_email'){
    var to = cfg('OWNER_EMAIL','');
    if (!to) return {ok:false,error:'OWNER_EMAIL is not set. Add it in Project Settings > Script properties.'};
    try { GmailApp.sendEmail(to, 'NYC planner test email', 'If you can read this, the planner can send email.'+siteLine(), {name:'NYC planner'}); return {ok:true,sentTo:to}; }
    catch(e){ mailError(e); return {ok:false,error:String(e)}; }
  }
  if (b.action === 'admin_state'){ Object.keys(d.items).forEach(function(id){ var it=d.items[id]; it.ks=ksOf(it); it.k=it.ks[0]; it.acts=actsOf(it); }); return {ok:true,v:2,items:d.items,avail:d.avail,ideas:d.ideas,lastMailError:cfg('LAST_MAIL_ERROR','')}; }
  if (b.action === 'decide'){
    var id2 = str(b.id,32), it = d.items[id2]; if (!it) return {ok:false};
    it.s = STATES.indexOf(b.s) >= 0 ? b.s : 'pending';
    pr.setProperty('item:'+id2, JSON.stringify(it));
    var emailed = false; if (b.notify !== false && it.s !== 'pending') emailed = notifyFriend(it);
    return {ok:true,emailed:emailed};
  }
  if (b.action === 'avail'){ var ak = str(b.k,4); if (KEYS.indexOf(ak) < 0) return {ok:false}; pr.setProperty('av:'+ak, b.v === 'busy' ? 'busy' : 'free'); return {ok:true}; }
  if (b.action === 'plan'){ var pk = str(b.k,4); if (KEYS.indexOf(pk) < 0) return {ok:false}; var pid = newId(); pr.setProperty('item:'+pid, JSON.stringify({k:pk,kind:'act',act:str(b.act,40),s:'plan',t:Date.now()})); return {ok:true,id:pid}; }
  if (b.action === 'remove'){ pr.deleteProperty('item:'+str(b.id,32)); return {ok:true}; }
  if (b.action === 'restore'){ var rid = str(b.id,32); if (!IDRE.test(rid) || !b.rec || !ksOf(b.rec).length) return {ok:false}; pr.setProperty('item:'+rid, JSON.stringify(b.rec).slice(0,8000)); return {ok:true}; }
  if (b.action === 'idea_add'){ var x = b.rec || {}, nx = {name:str(x.name,60).trim(),where:str(x.where,60),when:str(x.when,60),why:str(x.why,160),t:Date.now()}; if (!nx.name) return {ok:false}; var iid = newId(); pr.setProperty('idea:'+iid, JSON.stringify(nx)); return {ok:true,id:iid}; }
  if (b.action === 'idea_del'){ pr.deleteProperty('idea:'+str(b.id,32)); return {ok:true}; }
  return {ok:false,error:'unknown action'};
}

function mailError(msg){ try { props().setProperty('LAST_MAIL_ERROR', new Date().toISOString()+' '+String(msg).slice(0,300)); } catch(e){} }

function siteLine(){ var u = cfg('SITE_URL',''); return u ? '\n\nOpen the planner: '+u : ''; }

function notifyOwner(rec, cancelled){
  var to = cfg('OWNER_EMAIL',''); if (!to){ mailError('OWNER_EMAIL is not set in Script properties'); return; }
  var when = whenText(rec), subj, body;
  if (cancelled){ subj = rec.who+' cancelled: '+rec.what; body = rec.who+' cancelled "'+rec.what+'" on '+when+'. That time is open again.'; }
  else if (rec.kind === 'invite'){ subj = 'Invitation from '+rec.who+': '+rec.what; body = rec.who+' invited you to '+rec.what+' on '+when+(rec.time?', '+rec.time:'')+(rec.where?', '+rec.where:'')+'.'+(rec.note?'\n\nNote: '+rec.note:'')+'\n\nOpen your Requests tab to reply.'; }
  else { subj = 'New request from '+rec.who+': '+rec.what; body = rec.who+' would like '+rec.what+' on '+when+(rec.time?', '+rec.time:'')+'.'+(rec.note?'\n\nNote: '+rec.note:'')+'\n\nThe time is held until you approve or decline it in your Requests tab.'; }
  try { GmailApp.sendEmail(to, subj, body + siteLine() + (rec.email ? '\n\nTheir email: '+rec.email : ''), {name: 'NYC planner'}); } catch(e){ mailError(e); }
}

function notifyFriend(it){
  if (!it.email) return false;
  var name = cfg('OWNER_NAME','Vanessa'), when = whenText(it), subj, body, inv = it.kind === 'invite';
  if (it.s === 'confirmed'){ subj = inv ? name+' is coming to '+it.what : name+' confirmed: '+it.what; body = (inv ? name+' will be at '+it.what+' on '+when+'. ' : name+' confirmed '+it.what+' on '+when+'. ')+'See you then!'; }
  else { subj = inv ? name+' can\'t make '+it.what : name+' can\'t do '+it.what+' then'; body = inv ? name+' can\'t make '+it.what+' on '+when+' this time. Thanks so much for the invite!' : name+' can\'t do '+it.what+' on '+when+'. That time is open again, so pick another one on the planner.'; }
  try { GmailApp.sendEmail(it.email, subj, 'Hi '+it.who+',\n\n'+body+siteLine(), {name: name}); return true; } catch(e){ mailError(e); return false; }
}
