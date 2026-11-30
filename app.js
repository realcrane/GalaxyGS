/* Recorded views use saved images. The two Free scenes load display Gaussians. */
(function () {
  "use strict";
  const ids = ["scene-select","mode-select","method-select","view-select","view-select-label","reset-button","previous-view","next-view","free-camera-button",
    "viewport","galaxy-canvas","prediction-image","gt-image","dataset-label","scene-title","ours-title","ours-view-label","reference-view-label",
    "rotate-button","expand-button","free-trim-note","loading-overlay","loading-message","loading-progress","loading-percent",
    "error-overlay","error-title","error-message","retry-button","announcement","canvas-instructions",
    "ours-frame","reference-panel","reference-status","reference-message","reference-retry","camera-map","camera-map-active","camera-map-frame","camera-pose-note",
    "baseline-gallery","baseline-grid","baseline-view-label","free-availability","live-camera-marker","live-camera-key"];
  const ui = Object.fromEntries(ids.map(id => [id,document.getElementById(id)]));
  const fixedCameraNote = ui["camera-pose-note"].textContent;
  const fixedCameraLabel = ui["camera-map"].getAttribute("aria-label");
  const freeViewOption = new Option("Free camera", "");
  freeViewOption.disabled = true;
  freeViewOption.hidden = true;
  let freeAvailability = "";
  const datasetLabels = {auriga:"Auriga", tng:"TNG50"};
  const pendingAssets = new Map();
  const state = {scenes:[],scene:null,mode:null,method:null,referenceView:null,serial:0,ready:false,loading:false,error:null,
    predictionReady:false,referenceReady:false,predictionError:null,referenceError:null,predictionSrc:null,referenceSrc:null,resultStatus:"loading",
    matchedReference:false,freeActive:false,renderer:null,groupId:null,
    cameraMap:null,frameWaiter:null,playing:false,playSerial:0,playTimer:0,
    gallerySerial:0,galleryKey:null,galleryReady:false};
  const nextPaint = () => new Promise(resolve => requestAnimationFrame(resolve));
  function announce(message){ui.announcement.textContent=message;}
  function canFree(scene=state.scene,mode=state.mode,method=state.method){
    return Boolean(scene?.allowFree && method.id === "ours" && scene.groups[mode.group]);
  }
  function rendererControls(enabled=state.ready) {
    ui["previous-view"].disabled = !enabled;
    ui["next-view"].disabled = !enabled;
    ui["previous-view"].hidden = state.freeActive;
    ui["next-view"].hidden = state.freeActive;
    ui["reset-button"].disabled = !state.referenceView;
    ui["rotate-button"].disabled = !state.playing && !enabled;
    ui["rotate-button"].hidden = state.freeActive || state.scene?.dataset === "tng";
    const freeButton = ui["free-camera-button"];
    freeButton.hidden = !canFree();
    freeButton.disabled = !enabled && !state.freeActive;
  }
  function resizeViewport(){
    const scopeHeight = ui["free-availability"].hidden ? 0 : 22;
    const poseHeight = ui["camera-pose-note"].offsetHeight;
    const heightBudget = !state.freeActive && innerWidth > 1050
      ? Math.max(275, innerHeight - 603 - scopeHeight - poseHeight)
      : Math.max(320, innerHeight - 300);
    const side=Math.max(1,Math.floor(Math.min(ui["ours-frame"].clientWidth,heightBudget)));
    ui.viewport.style.setProperty("--canvas-side",side+"px");
    ui.viewport.style.setProperty("--map-side",Math.max(1,Math.floor(Math.min(side,ui["camera-map-frame"].clientWidth)))+"px");
    state.cameraMap?.resize();state.renderer?.resize();
  }
  function loading(message,progress){
    state.loading=true;state.ready=false;ui["loading-overlay"].hidden=false;ui["error-overlay"].hidden=true;
    ui["loading-message"].textContent=message;
    if(Number.isFinite(progress)){ui["loading-progress"].value=Math.max(0,Math.min(100,progress));ui["loading-percent"].textContent=Math.round(progress)+"%";}
    else{ui["loading-progress"].removeAttribute("value");ui["loading-percent"].textContent="";}
    rendererControls(false);
  }
  function begin(){
    state.serial++;if(state.frameWaiter){state.frameWaiter.resolve();state.frameWaiter=null;}
    state.error=null;return state.serial;
  }
  function disposeFree() {
    state.renderer?.dispose();
    state.renderer = null;
    state.groupId = null;
    state.freeActive = false;
    state.cameraMap?.setLiveCamera(null);
    ui["galaxy-canvas"].hidden = true;
    ui.viewport.dataset.navigation = "fixed";
  }
  function setOptions(element, entries) {
    element.replaceChildren(...entries.map(entry => new Option(entry.label, entry.id)));
    element.disabled = false;
  }
  function initScene(scene, mode) {
    if (state.scene !== scene) {
      state.method = scene.fixed.methods.find(method => method.id === scene.defaultMethod);
      state.referenceView = scene.views.find(view => view.id === scene.defaultView);
      const groups = ["train", "test"].map(split => {
        const group = document.createElement("optgroup");
        group.label = split.toUpperCase();
        for (const view of scene.views.filter(view => view.split === split)) {
          group.append(new Option(view.label, view.id));
        }
        return group;
      });
      ui["view-select"].replaceChildren(...groups);
      ui["view-select"].disabled = false;
      state.cameraMap.setViews(scene.views, scene.cameraMapCenter, state.referenceView.id);
      setOptions(ui["mode-select"], scene.modes);
      setOptions(ui["method-select"], scene.fixed.methods);
    }
    state.scene = scene;
    state.mode = mode;
    ui["mode-select"].value = mode.id;
    ui["method-select"].value = state.method.id;
    ui["scene-select"].value = scene.id;
  }
  function updateLabels() {
    const {scene, method, referenceView, freeActive} = state;
    const {label} = referenceView;
    ui["dataset-label"].textContent = datasetLabels[scene.dataset];
    ui["scene-title"].textContent = scene.displayScene ?? scene.scene;
    ui["ours-title"].textContent = method.label;
    ui["ours-view-label"].textContent = freeActive ? "Free view" : label;
    ui["reference-view-label"].textContent = label;
    ui["camera-map-active"].textContent = freeActive ? "Live" : label;
    state.cameraMap.setActive(freeActive ? null : referenceView.id);
    ui["live-camera-key"].hidden = !freeActive;
    ui["camera-pose-note"].textContent = freeActive
      ? "Select a marker to move the free camera."
      : fixedCameraNote;
    ui["camera-map"].setAttribute("aria-label", freeActive
      ? "Live free-camera position. Select a marker, or use the Camera direction menu."
      : fixedCameraLabel);
    const viewSelect = ui["view-select"];
    if (freeActive) {
      if (!viewSelect.contains(freeViewOption)) viewSelect.prepend(freeViewOption);
    } else {
      freeViewOption.remove();
    }
    ui["view-select-label"].textContent = freeActive ? "Camera direction" : "Fixed view";
    viewSelect.setAttribute("aria-label", freeActive ? "Free camera direction" : "Fixed training or test view");
    viewSelect.value = freeActive ? "" : referenceView.id;
    ui["free-camera-button"].textContent = freeActive ? "Back to Fixed View" : "Open Free Camera";
    ui["reset-button"].textContent = freeActive ? "Back to fixed view" : "Reset view";
    ui["free-availability"].textContent = freeActive
      ? "Drag the galaxy to rotate. Scroll or pinch to zoom."
      : freeAvailability;
    ui["canvas-instructions"].textContent = freeActive
      ? "Drag to orbit · Zoom within camera radius · Home Return"
      : "Select a camera · ← / → Previous / next · Home Reset";
    ui["free-trim-note"].hidden = !freeActive;
    ui["reference-panel"].hidden = freeActive;
    ui["baseline-gallery"].hidden = freeActive;
    ui["baseline-view-label"].textContent = label;
    for (const button of ui["baseline-grid"].querySelectorAll("button[data-method]")) {
      button.setAttribute("aria-pressed", String(button.dataset.method === method.id));
    }
    rendererControls();
    resizeViewport();
  }
  async function decompressAsset(header, chunks, reportProgress) {
    const n = header.pointCount, bands = header.bandIndices.length;
    const floats = n * (9 + 2 * bands), expected = 4 * floats;
    const chars = chunks.reduce((count, chunk) => count + chunk.length, 0);
    const padding = chunks.at(-1).match(/=*$/)[0].length;
    const compressed = new Uint8Array(chars / 4 * 3 - padding);
    let written = 0;
    for (const [index, chunk] of chunks.entries()) {
      const decoded = atob(chunk);
      for (let i = 0; i < decoded.length; i++) compressed[written++] = decoded.charCodeAt(i);
      reportProgress(5 + 25 * written / compressed.length);
      if (index % 4 === 0) await nextPaint();
    }
    const reader = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
    const buffer = new ArrayBuffer(expected), bytes = new Uint8Array(buffer);
    let offset = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (offset + value.byteLength > expected) throw new Error("Galaxy data length exceeds its metadata");
      // Four byte planes on disk; interleaved little-endian Float32 in memory.
      let i = 0;
      while (i < value.byteLength) {
        const pos = offset + i, plane = Math.floor(pos / floats), sample = pos % floats;
        const end = Math.min(value.byteLength, i + floats - sample);
        for (let dest = sample * 4 + plane; i < end; i++, dest += 4) bytes[dest] = value[i];
      }
      offset += value.byteLength;
      reportProgress(30 + 55 * offset / expected);
    }
    if (offset !== expected) throw new Error("Galaxy data is incomplete");
    let floatOffset = 0;
    function section(length) { const view = new Float32Array(buffer, floatOffset * 4, length); floatOffset += length; return view; }
    return { header, xyz: section(n * 3), covariance: section(n * 6),
      radiance: section(n * bands), opacity: section(n * bands) };
  }

  window.GalaxyAssets = {
    register(id, header, encoded) {
      const pending = pendingAssets.get(id);
      if (!pending) return; // An obsolete scene request must not replace the current one.
      if (pending.serial !== state.serial) { pending.resolve(null); return; }
      decompressAsset(header, encoded, pending.progress).then(pending.resolve, pending.reject);
    },
  };

  // Catalog paths (fixed/…, assets/…) resolve against the CDN, not the page.
  const assetBase = "https://galaxygs.cdn.yilmazdoga.net/";
  const assetURL = src => new URL(src, assetBase).href;
  function loadGroup(group, serial) {
    if (pendingAssets.has(group.id)) {
      const existing = pendingAssets.get(group.id); existing.serial = serial; return existing.promise;
    }
    const script = document.createElement("script");
    const pending = {serial,
      progress(value) { if (pending.serial === state.serial) loading(`Opening ${state.scene.label}…`, value); } };
    pending.promise = new Promise((resolve, reject) => {
      pending.resolve = resolve; pending.reject = reject;
      script.onerror = () => reject(new Error(`Could not load ${group.src}`));
      script.src = assetURL(group.src);
    }).finally(() => { script.remove(); pendingAssets.delete(group.id); });
    pendingAssets.set(group.id, pending); document.head.append(script);
    return pending.promise;
  }


  const framePath = (method, view, mode) => method.frames[view.id][mode.id];
  const gtPath = (scene, view, mode) => scene.fixed.gt[view.id][mode.id];
  function currentGT(scene, view, mode) {
    const image = ui["gt-image"];
    return image.src === assetURL(gtPath(scene, view, mode)) && image.complete && image.naturalWidth
      ? {image, src:image.src}
      : null;
  }
  function loadImage(src, alt) {
    return new Promise(resolve => {
      const image = new Image();
      image.alt = alt;
      image.className = "fixed-image";
      image.draggable = false;
      image.onload = () => resolve({image, src:image.src});
      image.onerror = () => resolve({error:"The saved image could not be opened."});
      image.src = assetURL(src);
    });
  }
  function loadMethodGallery(scene,mode,view){
    const key=[scene.id,mode.id,view.id].join("/");
    if(key===state.galleryKey)return;
    const serial=++state.gallerySerial;state.galleryKey=key;state.galleryReady=false;
    ui["baseline-grid"].replaceChildren();
    const tasks=scene.fixed.methods.map(method=>{
      const card=document.createElement("button");card.type="button";card.className="baseline-card";card.dataset.method=method.id;
      card.setAttribute("aria-pressed",String(state.method?.id===method.id));card.setAttribute("aria-label","View "+method.label+" in the large comparison");
      const label=document.createElement("span");label.className="baseline-name";label.textContent=method.label;
      const frame=document.createElement("span");frame.className="baseline-image-frame";
      const message=document.createElement("span");message.className="baseline-status";message.textContent="Loading…";frame.append(message);
      card.append(label,frame);ui["baseline-grid"].append(card);
      card.addEventListener("click",()=>{
        state.method=method;selectFixed(scene,mode);
      });
      return loadImage(framePath(method,view,mode),method.label+" · "+scene.label+" · "+mode.label+" · "+view.label).then(result=>{
        if(serial!==state.gallerySerial)return;
        if(result.image){
          result.image.className="baseline-image";result.image.draggable=false;result.image.dataset.method=method.id;
          frame.replaceChildren(result.image);card.dataset.status="ready";
        }else{
          message.textContent="Unavailable";
          card.dataset.status="unavailable";card.disabled=true;
          card.setAttribute("aria-label",method.label+": "+message.textContent);
        }
      });
    });
    Promise.all(tasks).then(()=>{if(serial===state.gallerySerial)state.galleryReady=true;});
  }
  function installImage(id,result){
    if(!result.image){ui[id].hidden=true;return false;}
    result.image.id=id;result.image.hidden=false;result.image.draggable=false;
    if(id==="gt-image")result.image.setAttribute("aria-describedby","reference-view-label");
    if(ui[id]!==result.image){ui[id].replaceWith(result.image);ui[id]=result.image;}
    return true;
  }
  function showGT(result){
    state.referenceReady=installImage("gt-image",result);state.referenceSrc=result.src||null;state.referenceError=result.error||null;
    ui["reference-status"].hidden=state.referenceReady;
    ui["reference-message"].textContent=result.error||"GT image not available for this camera and band.";
    ui["reference-retry"].hidden=!result.error;
  }
  function predictionFailure(message){
    ui["prediction-image"].hidden=true;ui["galaxy-canvas"].hidden=true;ui["error-overlay"].hidden=false;
    ui["error-title"].textContent="Prediction unavailable";ui["error-message"].textContent=message;
  }
  async function selectFixed(scene,mode,playing=false){
    const serial=begin();
    if(!playing)stopPlayback();
    disposeFree();initScene(scene,mode);
    const retainedGT=currentGT(scene,state.referenceView,mode);
    state.predictionReady=false;state.referenceReady=false;state.matchedReference=false;state.resultStatus="loading";
    state.predictionError=null;state.referenceError=null;state.predictionSrc=null;state.referenceSrc=null;
    ui["prediction-image"].hidden=true;ui["gt-image"].hidden=!retainedGT;ui["reference-status"].hidden=Boolean(retainedGT);
    ui["reference-message"].textContent="Opening GT…";ui["reference-retry"].hidden=true;
    loading("Opening saved images…");updateLabels();
    const view=state.referenceView, label=scene.label+" · "+mode.label+" · "+view.label;
    loadMethodGallery(scene,mode,view);
    const [prediction,gt]=await Promise.all([loadImage(framePath(state.method,view,mode),state.method.label+" · "+label),retainedGT||loadImage(gtPath(scene,view,mode),"GT · "+label)]);
    if(serial!==state.serial)return;
    state.predictionReady=installImage("prediction-image",prediction);state.predictionSrc=prediction.src||null;
    state.predictionError=prediction.error||null;showGT(gt);
    ui["loading-overlay"].hidden=true;ui["error-overlay"].hidden=state.predictionReady;
    state.resultStatus=state.predictionReady?"ready":"error";
    if(!state.predictionReady)predictionFailure(prediction.error);
    state.loading=false;state.ready=true;state.matchedReference=state.predictionReady&&state.referenceReady;
    updateLabels();announce(state.method.label+", "+(view?.label||"recorded view")+".");
  }
  function freeParameters(mode) {
    const {soft, upper} = mode.display;
    const [band] = mode.bands;
    return {kind:"single", bands:[band,band,band], soft, upper, exposure:1};
  }
  function waitFrame(bands, serial) {
    return new Promise((resolve, reject) => {
      state.frameWaiter = {serial, bands, resolve, reject};
    });
  }
  function onFrame(detail) {
    const pending = state.frameWaiter;
    if (pending && pending.serial === state.serial && detail.ready && detail.modeBands.join(",") === pending.bands.join(",")) {
      state.frameWaiter = null;
      pending.resolve();
    }
  }
  function recordedCamera(view) {
    const {camera} = view;
    return {...camera, referenceDistance:Math.hypot(...camera.position.map((v,i)=>v-camera.target[i]))};
  }
  async function selectFree(scene,mode){
    const savedCamera=state.freeActive&&state.renderer?state.renderer.getCamera():null;
    const serial=begin();stopPlayback();state.scene=scene;state.mode=mode;state.freeActive=true;
    state.predictionReady=false;state.predictionSrc=null;state.predictionError=null;state.resultStatus="loading";
    state.referenceReady=false;state.referenceSrc=null;state.referenceError=null;state.matchedReference=false;
    ui["prediction-image"].hidden=true;ui.viewport.dataset.navigation="free";
    loading("Opening AU display…");updateLabels();
    const view=state.referenceView;
    try{
      const group=scene.groups[mode.group];
      if(!state.renderer||state.groupId!==group.id){
        let payload=await loadGroup(group,serial);if(serial!==state.serial)return;
        if(!state.renderer)state.renderer=new window.GalaxyRenderer(ui["galaxy-canvas"],{
          onFrame, onResetRequest:reset,
          onCameraChange: ({camera}) => state.cameraMap.setLiveCamera(camera),
          onStatus: detail => {
            if(detail.state === "error") state.frameWaiter?.reject(new Error(detail.message));
          },
          renderAtSourceResolution:true,motionScale:0.625,hdrPrecision:"float32"
        });
        state.groupId=group.id;
        const prepared=state.renderer.setData(payload);payload=null;
        state.renderer.setCamera(savedCamera||recordedCamera(view));await prepared;if(serial!==state.serial)return;
      }
      ui["galaxy-canvas"].hidden=false;resizeViewport();
      const parameters=freeParameters(mode),frame=waitFrame(parameters.bands,serial);
      state.renderer.setMode(parameters);await frame;
      if(serial!==state.serial)return;
      state.predictionReady=true;state.loading=false;state.ready=true;state.resultStatus="ready";
      ui["loading-overlay"].hidden=true;ui["error-overlay"].hidden=true;updateLabels();
    }catch(error){
      if(serial!==state.serial)return;
      state.frameWaiter=null;
      state.loading=false;state.ready=true;state.resultStatus="error";state.error=error.message;state.predictionError=state.error;
      ui["loading-overlay"].hidden=true;predictionFailure(error.message);updateLabels();
    }
  }
  function select(scene,mode){
    if(state.freeActive&&scene.id===state.scene?.id&&canFree(scene,mode,state.method))return selectFree(scene,mode);
    return selectFixed(scene,mode);
  }
  function chooseView(view,playing=false){
    state.referenceView=view;
    return selectFixed(state.scene,state.mode,playing);
  }
  function chooseCamera(view) {
    if (!state.freeActive) return chooseView(view);
    ui["view-select"].value = "";
    if (state.predictionReady) {
      state.renderer.setCamera(recordedCamera(view));
      announce("Free camera moved to " + view.label + ".");
    }
  }
  function stopPlayback() {
    state.playSerial++;
    state.playing = false;
    clearTimeout(state.playTimer);
    ui["rotate-button"].setAttribute("aria-pressed", "false");
    ui["rotate-button"].querySelector("span").textContent = "Play views";
  }
  function stepView(direction) {
    if (!state.ready) return;
    const views = state.scene.views;
    const index = views.indexOf(state.referenceView);
    return chooseView(views[(index + direction + views.length) % views.length]);
  }
  function togglePlayback(){
    if(state.scene.dataset==="tng")return;
    if(state.playing)return stopPlayback();
    if(!state.ready||(state.scene?.views?.length||0)<2)return;
    state.playing=true;const generation=++state.playSerial;
    ui["rotate-button"].setAttribute("aria-pressed","true");ui["rotate-button"].querySelector("span").textContent="Pause";
    async function tick(){
      if(!state.playing||generation!==state.playSerial)return;
      const views=state.scene.views,index=views.findIndex(v=>v.id===state.referenceView?.id);
      await chooseView(views[(index+1)%views.length],true);
      if(state.playing&&generation===state.playSerial)state.playTimer=setTimeout(tick,1500);
    }
    state.playTimer=setTimeout(tick,1500);
  }
  function reset(){if(state.scene&&state.mode)return selectFixed(state.scene,state.mode);}
  ui["scene-select"].addEventListener("change",()=>{const scene=state.scenes.find(s=>s.id===ui["scene-select"].value);selectFixed(scene,scene.modes.find(m=>m.id===scene.defaultMode)||scene.modes[0]);});
  ui["mode-select"].addEventListener("change",()=>select(state.scene,state.scene.modes.find(m=>m.id===ui["mode-select"].value)));
  ui["method-select"].addEventListener("change",()=>{state.method=state.scene.fixed.methods.find(m=>m.id===ui["method-select"].value);selectFixed(state.scene,state.mode);});
  ui["view-select"].addEventListener("change",()=>chooseCamera(state.scene.views.find(v=>v.id===ui["view-select"].value)));
  ui["previous-view"].addEventListener("click",()=>stepView(-1));ui["next-view"].addEventListener("click",()=>stepView(1));
  ui["free-camera-button"].addEventListener("click", () => {
    if (state.freeActive) return reset();
    if (state.ready && canFree()) return selectFree(state.scene, state.mode);
  });
  ui["reset-button"].addEventListener("click",reset);ui["rotate-button"].addEventListener("click",togglePlayback);
  ui["retry-button"].addEventListener("click",()=>{if(!state.scene)return location.reload();return state.freeActive?selectFree(state.scene,state.mode):reset();});
  ui["reference-retry"].addEventListener("click",reset);
  ui["ours-frame"].addEventListener("keydown",event=>{
    if(state.freeActive)return;
    if(event.key==="ArrowLeft"||event.key==="ArrowRight"){event.preventDefault();stepView(event.key==="ArrowLeft"?-1:1);}
    if(event.key==="Home"){event.preventDefault();reset();}
  });
  ui["galaxy-canvas"].addEventListener("pointerdown",stopPlayback);
  ui["expand-button"].addEventListener("click",async()=>{
    try{if(document.fullscreenElement)await document.exitFullscreen();else if(ui.viewport.requestFullscreen)await ui.viewport.requestFullscreen();else ui.viewport.classList.toggle("expanded");}
    catch(_){ui.viewport.classList.toggle("expanded");}resizeViewport();
  });
  document.addEventListener("fullscreenchange",resizeViewport);
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stopPlayback();});
  new ResizeObserver(resizeViewport).observe(ui["ours-frame"]);
  window.GalaxyViewer={
    getState:()=>({scene:state.scene?.id,mode:state.mode?.id,method:state.method?.id,referenceView:state.referenceView?.id,ready:state.ready,loading:state.loading,
      error:state.error,predictionError:state.predictionError,referenceError:state.referenceError,predictionReady:state.predictionReady,referenceReady:state.referenceReady,resultStatus:state.resultStatus,
      matchedReference:state.matchedReference,predictionSrc:state.predictionSrc,referenceSrc:state.referenceSrc,
      navigationMode:state.freeActive?"free":"fixed",rendererLoaded:Boolean(state.renderer),group:state.groupId,pendingAssets:pendingAssets.size,playingViews:state.playing,
      galleryReady:state.galleryReady}),
    getCameraMapState:()=>state.cameraMap?.getState(),reset
  };
  async function start(){
    try{
      const catalog=window.GALAXY_CATALOG;
      state.scenes=catalog.scenes;
      const freeNames=state.scenes.filter(scene=>scene.allowFree)
        .map(scene=>scene.scene.replace(/^Au(\d+)$/, "Au-$1"));
      ui["free-availability"].hidden=!freeNames.length;
      if(freeNames.length)freeAvailability=`Free camera is available only for ${freeNames.join(" and ")} to limit the supplementary file size.`;
      const groups = Object.entries(datasetLabels).map(([dataset, label]) => {
        const group = document.createElement("optgroup");
        group.label = label;
        for (const scene of state.scenes.filter(scene => scene.dataset === dataset)) {
          group.append(new Option(scene.label, scene.id));
        }
        return group;
      });
      ui["scene-select"].replaceChildren(...groups);
      ui["scene-select"].disabled=false;
      state.cameraMap=new window.GalaxyCameraMap(ui["camera-map"],{
        onSelect:chooseCamera, liveMarker:ui["live-camera-marker"]
      });
      const scene=state.scenes.find(s=>s.id===catalog.defaultScene);
      await selectFixed(scene,scene.modes.find(m=>m.id===scene.defaultMode));
    }catch(error){
      state.error=String(error.message||error);state.loading=false;ui["loading-overlay"].hidden=true;
      predictionFailure("The comparison files could not be loaded from the CDN. Check your connection and try again.");
    }
  }
  start();
})();
