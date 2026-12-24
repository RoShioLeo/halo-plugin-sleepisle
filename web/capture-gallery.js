import {closeIcon} from './icons.js';
// The modal viewer shares the gallery's local URLs. Viewing never edits a batch.
export function createCaptureGallery({validate,allowEdit,onEdit,onError}){
  const root=document.getElementById('captureGallery');
  const get=id=>document.getElementById(id);
  const input=get('captureFiles'),thumbs=get('imagePreviews'),image=get('captureSourceImage');
  const viewer=get('captureSourceDialog'),viewport=get('captureSourceViewport');
  let files=[],urls=[],current=-1,zoom=1,locked=false;

  function fitWidth(){
    return Math.max(1,Math.min(image.naturalWidth,viewport.clientWidth));
  }
  function resize(){
    if(!viewer.open||current<0||!image.naturalWidth||!viewport.clientWidth)return;
    const width=Math.round(fitWidth()*zoom);
    image.style.width=width+'px';
    get('captureZoomValue').textContent=Math.round(100*width/image.naturalWidth)+'%';
    get('captureZoomOut').disabled=zoom<=minZoom();
    get('captureZoomIn').disabled=zoom>=8;
    get('captureFit').style.cursor=zoom===1?'zoom-in':'zoom-out';
  }
  function minZoom(){
    return image.naturalHeight?Math.min(.5,viewport.clientHeight*image.naturalWidth/(image.naturalHeight*fitWidth())):.5;
  }
  function changeZoom(next){
    if(!image.naturalWidth)return;
    const ratio=Math.max(minZoom(),Math.min(8,next))/zoom;
    const x=viewport.scrollLeft+viewport.clientWidth/2,y=viewport.scrollTop+viewport.clientHeight/2;
    zoom*=ratio;resize();
    viewport.scrollTo(x*ratio-viewport.clientWidth/2,y*ratio-viewport.clientHeight/2);
  }
  function open(index){
    if(!files[index])return;
    if(!viewer.open)viewer.showModal();
    select(index);
  }
  function select(index){
    if(!files.length)return;
    current=Math.max(0,Math.min(index,files.length-1));
    zoom=1;
    Array.from(thumbs.children).forEach((el,i)=>el.firstElementChild.setAttribute('aria-pressed',String(i===current)));
    for(const ref of document.querySelectorAll('#recognitionPreview [data-view-capture]')){
      ref.setAttribute('aria-pressed',String(Number(ref.dataset.viewCapture)===current));
    }
    const chosen=thumbs.children[current];
    thumbs.scrollLeft=chosen.offsetLeft-(thumbs.clientWidth-chosen.offsetWidth)/2;
    if(!viewer.open)return;
    image.alt='原始截图 '+(current+1)+'，'+files[current].name;
    image.src=urls[current];
    get('captureSourceCount').textContent=(current+1)+' / '+files.length;
    get('capturePrevious').disabled=current===0;
    get('captureNext').disabled=current===files.length-1;
    viewport.scrollTo(0,0);resize();
  }
  function set(next,index=0){
    if(viewer.open)viewer.close();
    urls.forEach(url=>URL.revokeObjectURL(url));
    files=Array.from(next);urls=files.map(file=>URL.createObjectURL(file));
    thumbs.replaceChildren();image.removeAttribute('src');current=-1;
    for(const [i,url] of urls.entries()){
      const item=document.createElement('div'),control=document.createElement('button'),preview=document.createElement('img');
      control.type='button';control.className='capture-thumb';control.setAttribute('aria-haspopup','dialog');
      control.setAttribute('aria-label','查看截图 '+(i+1)+'，'+files[i].name);
      control.onclick=()=>open(i);
      preview.src=url;preview.alt='';control.append(preview);
      const remove=document.createElement('button');
      remove.type='button';remove.className='capture-remove';remove.disabled=locked;
      remove.setAttribute('aria-label','移除截图 '+(i+1));remove.innerHTML=closeIcon;
      remove.onclick=()=>{
        const index=i<current?current-1:current;
        if(edit(files.filter((_,j)=>j!==i),index)){
          (thumbs.children[Math.min(i,files.length-1)]?.firstElementChild||get('chooseCapture')).focus();
        }
      };
      item.append(control,remove);thumbs.append(item);
    }
    root.classList.toggle('has-files',!!files.length);
    if(files.length)select(index);
  }
  function edit(next,index){
    if(locked)return;
    try{
      if(next.length)validate(next);
      if(!allowEdit())return;
      set(next,index);onEdit();return true;
    }catch(error){onError(error);}
  }
  function setBusy(value){
    locked=value;
    get('chooseCapture').disabled=value;
    thumbs.querySelectorAll('.capture-remove').forEach(button=>button.disabled=value);
  }
  get('chooseCapture').onclick=()=>input.click();
  input.onchange=()=>{
    const added=Array.from(input.files);input.value='';
    if(added.length)edit([...files,...added],files.length);
  };
  get('capturePrevious').onclick=()=>select(current-1);
  get('captureNext').onclick=()=>select(current+1);
  get('captureZoomIn').onclick=()=>changeZoom(zoom*1.25);
  get('captureZoomOut').onclick=()=>changeZoom(zoom/1.25);
  get('captureZoomValue').onclick=()=>changeZoom(1);
  get('captureFit').onclick=()=>changeZoom(zoom===1?image.naturalWidth/fitWidth():1);
  viewer.addEventListener('close',()=>{if(!viewer.open)image.removeAttribute('src');});
  viewer.addEventListener('click',event=>{if(event.target===viewer)viewer.close();});
  get('captureDialog').addEventListener('close',()=>{if(viewer.open)viewer.close();});
  image.onload=resize;
  new ResizeObserver(resize).observe(viewport);
  viewer.addEventListener('keydown',event=>{
    if(!files.length)return;
    const id={ArrowLeft:'capturePrevious',ArrowRight:'captureNext','+':'captureZoomIn','-':'captureZoomOut'}[event.key];
    if(id&&!get(id).disabled){event.preventDefault();get(id).click();}
  });
  return {set,select,open,setBusy,get index(){return current;},get files(){return files;},get urls(){return urls;}};
}
