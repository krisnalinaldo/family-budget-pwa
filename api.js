// Short-lived OAuth token persists across reloads until expiration; never cached by service worker.
let accessToken='', expiresAt=0, tokenClient, signing=false;
const sessionKey='family-budget-oauth-v25:'+CONFIG.clientId;
function hasSession(){return !!accessToken && Date.now()<expiresAt;}
function clearSession(){accessToken='';expiresAt=0;try{localStorage.removeItem(sessionKey)}catch(e){}}
function showAuth(message){
  const auth=document.getElementById('auth');auth.style.display='flex';
  document.getElementById('authmsg').textContent=message||'Sign in to continue.';
}
function resumeApp(){
  document.getElementById('auth').style.display='none';
  if(typeof queue!=='undefined'&&queue.length){stuck='';tries=0;toast('Saving…');pump();}
  else call('getData');
}
function signIn(){
  const msg=document.getElementById('authmsg');
  if(signing)return;
  if(hasSession()){resumeApp();return;}
  if(CONFIG.clientId.startsWith('PASTE')||CONFIG.deploymentId.startsWith('PASTE')){msg.textContent='Configure config.js first (see README).';return;}
  if(!window.google?.accounts?.oauth2){msg.textContent='Google sign-in has not loaded. Check your connection and try again.';return;}
  if(!tokenClient)tokenClient=google.accounts.oauth2.initTokenClient({
    client_id:CONFIG.clientId,
    scope:'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/script.external_request',
    callback:resp=>{
      signing=false;
      if(resp.error||!resp.access_token){msg.textContent='Sign-in was not completed.';return;}
      accessToken=resp.access_token;expiresAt=Date.now()+Math.max(0,Number(resp.expires_in)-30)*1000;
      try{localStorage.setItem(sessionKey,JSON.stringify({accessToken,expiresAt}));}catch(e){}
      resumeApp();
    },error_callback:()=>{signing=false;msg.textContent='Sign-in popup was closed or could not open. Try again.';}
  });
  signing=true;msg.textContent='Connecting to Google…';
  try{tokenClient.requestAccessToken({prompt:''});}catch(e){signing=false;msg.textContent='Could not open Google sign-in. Try again.';}
}
async function apiRun(fn,args){
  if(!hasSession()){clearSession();showAuth('Session expired. Continue with Google.');throw new Error('Sign in again.');}
  const token=accessToken;
  const res=await fetch('https://script.googleapis.com/v1/scripts/'+encodeURIComponent(CONFIG.deploymentId)+':run',{
    method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    cache:'no-store',body:JSON.stringify({function:fn,parameters:args,devMode:false})
  });
  if(res.status===401){if(accessToken===token){clearSession();showAuth('Session expired. Continue with Google.');}throw new Error('Session expired.');}
  const body=await res.json();
  if(!res.ok)throw new Error(body.error?.message||'Google API request failed.');
  if(body.error)throw new Error(body.error.details?.[0]?.errorMessage||body.error.message||'Script failed.');
  if(!body.done||!body.response)throw new Error('No completed response from Google.');
  return body.response.result;
}
function signOut(){if(typeof queue!=='undefined'&&(queue.length||running)){toast('Wait until changes are saved.');return;}clearSession();location.reload();}
try{const saved=JSON.parse(localStorage.getItem(sessionKey)||'null');if(saved){accessToken=saved.accessToken;expiresAt=saved.expiresAt;}}catch(e){}
if(hasSession())resumeApp();else clearSession();
