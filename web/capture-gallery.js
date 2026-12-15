// The selected files, thumbnails and inline viewer always share one order.
export function createCaptureGallery({validate,allowEdit,onEdit,onError}){
  const root=document.getElementById('captureGallery');
  const get=id=>root.querySelector('#'+id);
  const input=get('captureFiles'),thumbs=get('imagePreviews'),image=get('captureSourceImage');
  const viewport=get('captureSourceViewport');
  let files=[],urls=[],current=-1,zoom=1,locked=false;

  function fitWidth(){
    return Math.max(1,Math.min(image.naturalWidth,viewport.clientWidth));
  }
  function resize(){
    if(current<0||!image.naturalWidth||!viewport.clientWidth)return;
    const width=Math.round(fitWidth()*zoom);
    image.style.width=width+'px';
    get('captureZoomValue').textContent=Math.round(100*width/image.naturalWidth)+'%';
    get('captureZoomOut').disabled=zoom<=.5;
    get('captureZoomIn').disabled=zoom>=8;
    get('captureFit').style.cursor=zoom===1?'zoom-in':'zoom-out';
  }
  function select(index){
    if(!files.length)return;
    current=Math.max(0,Math.min(index,files.length-1));
    zoom=1;
    image.alt='原始截图 '+(current+1)+'，'+files[current].name;
    image.src=urls[current];
    get('captureSourceCount').textContent=(current+1)+' / '+files.length;
    get('capturePrevious').disabled=current===0;
    get('captureNext').disabled=current===files.length-1;
    Array.from(thumbs.children).forEach((el,i)=>el.setAttribute('aria-pressed',String(i===current)));
    for(const ref of document.querySelectorAll('#recognitionPreview [data-view-capture]')){
      ref.setAttribute('aria-pressed',String(Number(ref.dataset.viewCapture)===current));
    }
    const chosen=thumbs.children[current];
    thumbs.scrollLeft=chosen.offsetLeft-(thumbs.clientWidth-chosen.offsetWidth)/2;
    viewport.scrollTo(0,0);resize();
  }
  function set(next,index=0){
    urls.forEach(url=>URL.revokeObjectURL(url));
    files=Array.from(next);urls=files.map(file=>URL.createObjectURL(file));
    thumbs.replaceChildren();image.removeAttribute('src');current=-1;
    for(const [i,url] of urls.entries()){
      const control=document.createElement('button'),preview=document.createElement('img');
      control.type='button';control.setAttribute('aria-label','查看截图 '+(i+1)+'，'+files[i].name);
      control.onclick=()=>select(i);
      preview.src=url;preview.alt='';control.append(preview);thumbs.append(control);
    }
    get('captureOriginal').hidden=!files.length;
    root.classList.toggle('has-files',!!files.length);
    if(files.length)select(index);
  }
  function edit(next,index){
    if(locked)return;
    try{
      if(next.length)validate(next);
      if(!allowEdit())return;
      set(next,index);onEdit();
    }catch(error){onError(error);}
  }
  function setBusy(value){
    locked=value;
    get('chooseCapture').disabled=get('removeCapture').disabled=value;
  }
  get('chooseCapture').onclick=()=>input.click();
  input.onchange=()=>{
    const added=Array.from(input.files);input.value='';
    if(added.length)edit([...files,...added],files.length);
  };
  get('removeCapture').onclick=()=>{
    edit(files.filter((_,i)=>i!==current),current);
    if(!files.length)get('chooseCapture').focus();
  };
  get('capturePrevious').onclick=()=>select(current-1);
  get('captureNext').onclick=()=>select(current+1);
  get('captureZoomIn').onclick=()=>{zoom=Math.min(8,zoom*1.25);resize();};
  get('captureZoomOut').onclick=()=>{zoom=Math.max(.5,zoom/1.25);resize();};
  get('captureFit').onclick=()=>{zoom=zoom===1?image.naturalWidth/fitWidth():1;resize();};
  image.onload=resize;
  new ResizeObserver(resize).observe(viewport);
  root.addEventListener('keydown',event=>{
    if(!files.length)return;
    const id={ArrowLeft:'capturePrevious',ArrowRight:'captureNext','+':'captureZoomIn','-':'captureZoomOut'}[event.key];
    if(id&&!get(id).disabled){event.preventDefault();get(id).click();}
  });
  return {set,select,setBusy,get index(){return current;},get files(){return files;},get urls(){return urls;}};
}
