/* Version discovery is separate from installation. Native clients hand off to
   the official publisher/SideStore; this code never installs executable files. */
(function () {
  'use strict';
  var VERSION = '2.1.2';
  var REPO = 'aghamorad/jeopardy-iranian-edition';
  var PAGES = 'https://aghamorad.github.io/jeopardy-iranian-edition/version.json';
  var API = 'https://api.github.com/repos/' + REPO + '/releases/latest';
  var RELEASE = 'https://github.com/' + REPO + '/releases/';
  var state = 'idle', latest = null, msg = '', handlers = {}, inFlight = null;
  function set(next, text) {
    state = next; msg = text || ''; if (handlers.state) handlers.state(state, latest, msg); return state;
  }
  function parse(v) {
    return typeof v === 'string' && /^(?:0|[1-9][0-9]{0,5})(?:\.(?:0|[1-9][0-9]{0,5})){2}$/.test(v);
  }
  function newer(a,b) { var x=a.split('.').map(Number), y=b.split('.').map(Number);
    for(var i=0;i<3;i++) if(x[i]!==y[i]) return x[i]>y[i]; return false; }
  function tagURL(v) { return RELEASE + 'tag/v' + v; }
  function json(url) {
    var ctl = window.AbortController ? new AbortController() : null, timer;
    var request = Promise.resolve().then(function () {
      return window.fetch(url,{ cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer',
        redirect:'error', signal:ctl ? ctl.signal : undefined });
    }).then(function (r) { if (!r.ok) throw Error('HTTP '+r.status); return r.json(); });
    return Promise.race([request,new Promise(function(_,reject) { timer=setTimeout(function(){
      if(ctl) ctl.abort(); reject(Error('timeout')); },4500); })]).finally(function(){clearTimeout(timer);});
  }
  function check() {
    if(inFlight) return inFlight;
    latest=null; if (!window.fetch) return Promise.resolve(set('unknown'));
    set('checking');
    // GitHub releases are authoritative; Pages may be deliberately undeployed.
    // Only a transport/HTTP/timeout failure falls back, never malformed or
    // prerelease API metadata. A stale Pages feed cannot mask a live release.
    inFlight=json(API).then(function(d){
      var v=d && typeof d.tag_name==='string' && d.tag_name.slice(1);
      if(!parse(v) || d.tag_name!=='v'+v || d.prerelease!==false || d.draft!==false || d.html_url!==tagURL(v)) throw Error('Invalid release');
      return v;
    },function(){return json(PAGES).then(function(d){
      if(!d || !parse(d.version) || d.tag!=='v'+d.version || d.releaseUrl!==tagURL(d.version)) throw Error('Invalid release');
      return d.version;
    });}).then(function(v){ latest=v;return set(newer(v,VERSION)?'stale':'current');},function(){ latest=null;return set('unknown');})
      .finally(function(){inFlight=null;});
    return inFlight;
  }
  function install() {
    if(state!=='stale' || !parse(latest)) return Promise.resolve(false);
    var w=window, h=w.webkit && w.webkit.messageHandlers;
    if(h && h.updater) {
      try { h.updater.postMessage(latest); } catch(e) { set('stale','Could not open the update.'); }
      return Promise.resolve(true);
    }
    if(location.hostname==='appassets.androidplatform.net') { location.assign(tagURL(latest)); return Promise.resolve(true); }
    // A PWA must never touch other products' caches, or discard a good offline
    // copy on failed refresh. Only the user's explicit action reloads this tab.
    set('updating'); var scope=new URL('./',document.baseURI).href;
    var sw=navigator.serviceWorker;
    return Promise.resolve().then(function(){return sw && sw.getRegistration ? sw.getRegistration(scope) : null;})
      .then(function(reg){ if(reg && reg.scope===scope) return reg.update(); })
      .then(function(){window.location.reload();return true;},function(){set('stale','Could not refresh. Your existing copy is unchanged.');return false;});
  }
  window.__geniusUpdateStatus=function(p){ if(p && typeof p.message==='string') set('stale',p.message); };
  function open(url) {
    var h=window.webkit && window.webkit.messageHandlers;
    if(h && h.links) {h.links.postMessage(url);return;}
    window.open(url,'_blank','noopener,noreferrer');
  }
  window.Update={version:VERSION,check:check,install:install,state:function(){return state;},latest:function(){return latest;},
    message:function(){return msg;}, notesURL:function(){return parse(latest)?tagURL(latest):RELEASE+'latest';},
    on:function(k,fn){handlers[k]=fn;return this;},
    fill:function(root){(root||document).querySelectorAll('[data-version]').forEach(function(e){e.textContent='v'+VERSION;});},open:open};
})();
