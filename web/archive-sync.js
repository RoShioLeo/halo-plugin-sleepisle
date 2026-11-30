export class ArchiveSync {
  constructor({store,apply,canPull,onError,onSynced,interval=15000}){
    Object.assign(this,{store,apply,canPull,onError,onSynced,interval});
    this.pending=null;this.authError='';this.wake=()=>this.pull();
  }

  async refresh(manual){
    try{this.apply(await this.store.refresh());this.authError='';return true;}
    catch(error){
      const auth=[401,403].includes(error.status)||error.code==='account-changed';
      if(manual||auth&&this.authError!==error.message){this.onError(error);this.authError=error.message;}
      return false;
    }
  }

  async pull(manual=false){
    if(!manual&&!this.canPull())return false;
    this.pending??=this.refresh(manual).finally(()=>this.pending=null);
    const ok=await this.pending;if(manual&&ok)this.onSynced();return ok;
  }

  start(){
    if(this.timer)return;
    window.addEventListener('focus',this.wake);
    document.addEventListener('visibilitychange',this.wake);
    this.timer=setInterval(this.wake,this.interval);
  }

  stop(){
    clearInterval(this.timer);this.timer=null;
    window.removeEventListener('focus',this.wake);
    document.removeEventListener('visibilitychange',this.wake);
  }
}
