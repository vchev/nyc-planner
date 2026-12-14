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
 */

var DAYS = [[26,'Dec',6],[27,'Dec',0],[28,'Dec',1],[29,'Dec',2],[30,'Dec',3],[31,'Dec',4],[1,'Jan',5],[2,'Jan',6],[3,'Jan',0],[4,'Jan',1]];
var DOWL = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
var SLOTN = {am:'morning / lunch', pm:'afternoon', ev:'evening'};
var KEYS = (function(){var a=[];for(var i=0;i<10;i++){['am','pm','ev'].forEach(function(s){a.push(i+s)})}return a})();
var IDRE = /^[a-z0-9]{6,32}$/;
var STATES = ['pending','confirmed','declined'];

function props(){ return PropertiesService.getScriptProperties(); }
function cfg(k, d){ var v = props().getProperty(k); return v == null || v === '' ? d : v; }
function str(v, n){ return String(v == null ? '' : v).slice(0, n); }
function defAvail(k){ return (k === '9am' || k === '9pm') ? 'busy' : 'free'; }
function newId(){ return Utilities.getUuid().replace(/-/g,'').slice(0,20); }
function longLabel(k){ var i=+k[0], s=k.slice(1), d=DAYS[i]; return DOWL[d[2]]+', '+d[1]+' '+d[0]+' ('+SLOTN[s]+')'; }

function load(){
  var all = props().getProperties(), d = {items:{}, avail:{}, ideas:{}};
  Object.keys(all).forEach(function(k){
    try{
      if (k.indexOf('item:') === 0) d.items[k.slice(5)] = JSON.parse(all[k]);
      else if (k.indexOf('av:') === 0) d.avail[k.slice(3)] = all[k];
      else if (k.indexOf('idea:') === 0) d.ideas[k.slice(5)] = JSON.parse(all[k]);
    }catch(e){}
  });
  return d;
}
function av(d,k){ return d.avail[k] || defAvail(k); }
function isLive(it){ return it.s !== 'declined'; }
function blocks(it){ return it.kind === 'act' || (isLive(it) && (it.kind !== 'invite' || it.s === 'confirmed')); }
function isBlocked(d,k){ if (av(d,k) === 'busy') return true; for (var id in d.items){ var it=d.items[id]; if (it.k === k && blocks(it)) return true; } return false; }
function takenIdeas(d){ var t=[]; for (var id in d.items){ var it=d.items[id]; if (it.act && isLive(it)) t.push(it.act); } return t; }

/* What anyone with the link may see: no names, no notes. */
function publicState(d){
  var ideas = Object.keys(d.ideas).map(function(id){ var x=d.ideas[id]; return {id:id,name:x.name,where:x.where,when:x.when,why:x.why,t:x.t}; });
  return { blocked: KEYS.filter(function(k){return isBlocked(d,k)}), busy: KEYS.filter(function(k){return av(d,k)==='busy'}), taken: takenIdeas(d), ideas: ideas };
}
function out(o){ return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function doGet(e){
  var d = load(), p = (e && e.parameter) || {}, res = {ok:true};
  var pub = publicState(d); for (var k in pub) res[k] = pub[k];
  if (p.action === 'mine'){
    res.mine = {};
    String(p.ids||'').split(',').slice(0,30).forEach(function(id){
      if (IDRE.test(id) && d.items[id]) { var it = d.items[id]; res.mine[id] = {k:it.k,kind:it.kind,what:it.what,who:it.who,time:it.time,where:it.where,note:it.note,s:it.s,t:it.t}; }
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
    var r = b.rec || {}, k = str(r.k,4);
    if (KEYS.indexOf(k) < 0) return {ok:false,error:'bad slot'};
    var kind = r.kind === 'invite' ? 'invite' : 'book';
    var who = str(r.who,40).trim(), what = str(r.what,80).trim();
    if (!who || !what) return {ok:false,error:'missing'};
    if (kind === 'book' && isBlocked(d,k)) return {ok:false,error:'taken'};
    var act = str(r.act,40);
    if (act && takenIdeas(d).indexOf(act) >= 0) return {ok:false,error:'idea_taken'};
    var email = str(r.email,120).trim(); if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) email = '';
    var rec = {k:k,kind:kind,who:who,what:what,note:str(r.note,300),time:str(r.time,40),where:str(r.where,100),email:email,act:act,s:'pending',t:Date.now()};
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
  if (b.action === 'admin_state') return {ok:true,items:d.items,avail:d.avail,ideas:d.ideas};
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
  if (b.action === 'restore'){ var rid = str(b.id,32); if (!IDRE.test(rid) || !b.rec || KEYS.indexOf(str(b.rec.k,4)) < 0) return {ok:false}; pr.setProperty('item:'+rid, JSON.stringify(b.rec).slice(0,8000)); return {ok:true}; }
  if (b.action === 'idea_add'){ var x = b.rec || {}, nx = {name:str(x.name,60).trim(),where:str(x.where,60),when:str(x.when,60),why:str(x.why,160),t:Date.now()}; if (!nx.name) return {ok:false}; var iid = newId(); pr.setProperty('idea:'+iid, JSON.stringify(nx)); return {ok:true,id:iid}; }
  if (b.action === 'idea_del'){ pr.deleteProperty('idea:'+str(b.id,32)); return {ok:true}; }
  return {ok:false,error:'unknown action'};
}

function siteLine(){ var u = cfg('SITE_URL',''); return u ? '\n\nOpen the planner: '+u : ''; }

function notifyOwner(rec, cancelled){
  var to = cfg('OWNER_EMAIL',''); if (!to) return;
  var when = longLabel(rec.k), subj, body;
  if (cancelled){ subj = rec.who+' cancelled: '+rec.what; body = rec.who+' cancelled "'+rec.what+'" on '+when+'. That time is open again.'; }
  else if (rec.kind === 'invite'){ subj = 'Invitation from '+rec.who+': '+rec.what; body = rec.who+' invited you to '+rec.what+' on '+when+(rec.time?' at '+rec.time:'')+(rec.where?', '+rec.where:'')+'.'+(rec.note?'\n\nNote: '+rec.note:'')+'\n\nOpen your Requests tab to reply.'; }
  else { subj = 'New request from '+rec.who+': '+rec.what; body = rec.who+' would like '+rec.what+' on '+when+'.'+(rec.note?'\n\nNote: '+rec.note:'')+'\n\nThe time is held until you approve or decline it in your Requests tab.'; }
  try { MailApp.sendEmail(to, subj, body + siteLine() + (rec.email ? '\n\nTheir email: '+rec.email : '')); } catch(e){}
}

function notifyFriend(it){
  if (!it.email) return false;
  var name = cfg('OWNER_NAME','Vanessa'), when = longLabel(it.k), subj, body, inv = it.kind === 'invite';
  if (it.s === 'confirmed'){ subj = inv ? name+' is coming to '+it.what : name+' confirmed: '+it.what; body = (inv ? name+' will be at '+it.what+' on '+when+'. ' : name+' confirmed '+it.what+' on '+when+'. ')+'See you then!'; }
  else { subj = inv ? name+' can\'t make '+it.what : name+' can\'t do '+it.what+' then'; body = inv ? name+' can\'t make '+it.what+' on '+when+' this time. Thanks so much for the invite!' : name+' can\'t do '+it.what+' on '+when+'. That time is open again, so pick another one on the planner.'; }
  try { MailApp.sendEmail(it.email, subj, 'Hi '+it.who+',\n\n'+body+siteLine()); return true; } catch(e){ return false; }
}
