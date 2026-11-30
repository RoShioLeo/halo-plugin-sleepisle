const valueOf=field=>({value:field.value,checked:field.checked});
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

export function canRefreshView(){
  const typing=document.activeElement?.matches('textarea,select,input:not([type=checkbox],[type=radio],[type=hidden],[type=button],[type=file]),[contenteditable=true]');
  return !document.hidden&&!typing&&!document.querySelector('dialog[open]');
}

export class FormDraft {
  constructor(root,picker){this.root=root;this.picker=picker;this.baseline=new Map();}

  fields(){
    const fields=[...this.root().querySelectorAll('input,select,textarea')];
    return new Map(fields.map(field=>[field.id||(field.dataset.filter?'filter:'+field.dataset.filter:null),field]).filter(([key])=>key));
  }

  remember(){this.baseline=new Map([...this.fields()].map(([key,field])=>[key,valueOf(field)]));}

  edited(id){
    const field=this.fields().get(id),base=this.baseline.get(id);
    return Boolean(field&&base&&!same(valueOf(field),base));
  }

  changes(){
    return [...this.fields()].filter(([id,field])=>this.baseline.has(id)&&!same(valueOf(field),this.baseline.get(id)))
      .map(([id,field])=>[id,valueOf(field)]);
  }

  restore(changes){
    const fields=this.fields(),picker=this.picker();
    for(const [id,saved]of changes){
      const field=fields.get(id);if(!field)continue;
      if(picker.fields.has(field.id))picker.refresh(field.id,saved.value);else field.value=saved.value;
      field.checked=saved.checked;
    }
  }

  preserve(render){const changes=this.changes();render();this.restore(changes);}
}
