// Google Identity Services token flow. Tokens live only in memory.
let accessToken = '', expiresAt = 0, tokenClient;
function hasSession(){return !!accessToken && Date.now() < expiresAt;}
function showAuth(message){
  document.getElementById('auth').style.display='flex';
  document.getElementById('authmsg').textContent=message || 'Sign in to continue.';
}
function signIn(){
  const msg=document.getElementById('authmsg');
  if(CONFIG.clientId.startsWith('PASTE') || CONFIG.deploymentId.startsWith('PASTE')){
    msg.textContent='Configure config.js first (see README).';return;
  }
  if(!window.google?.accounts?.oauth2){msg.textContent='Google sign-in has not loaded. Check your connection and try again.';return;}
  if(!tokenClient) tokenClient=google.accounts.oauth2.initTokenClient({
    client_id:CONFIG.clientId,
    scope:'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/script.external_request',
    callback:resp=>{
      if(resp.error || !resp.access_token){msg.textContent='Sign-in was not completed.';return;}
      accessToken=resp.access_token;expiresAt=Date.now()+Math.max(0,Number(resp.expires_in)-60)*1000;
      document.getElementById('auth').style.display='none';
      if(typeof queue!=='undefined' && queue.length){stuck='';tries=0;toast('Saving…');pump();}
      else call('getData');
    },
    error_callback:()=>{msg.textContent='Sign-in popup was closed or could not open. Try again.';}
  });
  tokenClient.requestAccessToken();
}
async function apiRun(fn,args){
  if(!hasSession()){showAuth('Session expired. Sign in again.');throw new Error('Sign in again.');}
  const res=await fetch('https://script.googleapis.com/v1/scripts/'+encodeURIComponent(CONFIG.deploymentId)+':run',{
    method:'POST',headers:{Authorization:'Bearer '+accessToken,'Content-Type':'application/json'},
    body:JSON.stringify({function:fn,parameters:args,devMode:false})
  });
  if(res.status===401){accessToken='';showAuth('Sign in again.');throw new Error('Session expired.');}
  const body=await res.json();
  if(!res.ok)throw new Error(body.error?.message || 'Google API request failed.');
  if(body.error)throw new Error(body.error.details?.[0]?.errorMessage || body.error.message || 'Script failed.');
  if(!body.done || !body.response)throw new Error('No completed response from Google.');
  return body.response.result;
}
