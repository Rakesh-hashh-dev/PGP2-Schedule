import { useRef, useState } from "react";
import { Camera, ImagePlus, Trash2, Undo2 } from "lucide-react";

import { encodeScreenshot, captureTab, imageFromFile } from "../lib/feedbackImage.js";

export default function FeedbackImage({ image, change, load, busy }) {
  const file = useRef(null);
  const start = useRef(null);
  const [undo, setUndo] = useState(null);
  const [rect, setRect] = useState(null);
  const point = e => {
    const box = e.currentTarget.getBoundingClientRect();
    const clamp = n => Math.min(1, Math.max(0,n));
    return [clamp((e.clientX-box.left)/box.width),clamp((e.clientY-box.top)/box.height)];
  };
  function move(e) {
    if (!start.current) return;
    const [x,y] = start.current;
    const [a,b] = point(e);
    const area = [Math.min(x,a),Math.min(y,b),Math.abs(x-a),Math.abs(y-b)];
    setRect(area);
    return area;
  }
  function mask(e) {
    if (!start.current) return;
    const [x,y,w,h] = move(e);
    start.current = null;
    setRect(null);
    if (w < .01 || h < .01) return;
    const img = e.currentTarget.querySelector("img");
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img,0,0);
    ctx.fillStyle = "#111";
    ctx.fillRect(x*canvas.width,y*canvas.height,w*canvas.width,h*canvas.height);
    setUndo(image);
    load(() => encodeScreenshot(canvas,canvas.width,canvas.height));
  }
  return <div className="fb-attachment">
    {image ? <>
      <small>Drag over private details to cover them. Only the preview is sent.</small>
      <div className="fb-mask" onPointerDown={e => {
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = point(e);
      }} onPointerMove={move} onPointerUp={mask} onPointerCancel={() => { start.current=null; setRect(null); }}>
        <img draggable="false" src={image} alt="Screenshot preview" />
        {rect && <i style={{ left:rect[0]*100+"%",top:rect[1]*100+"%",width:rect[2]*100+"%",height:rect[3]*100+"%" }}/>}
      </div>
      <div className="fb-row">
        {undo && <button type="button" onClick={() => { change(undo); setUndo(null); }}><Undo2/>Undo mask</button>}
        <button type="button" onClick={() => { setUndo(null); change(null); }}><Trash2/>Remove</button>
      </div>
    </> : <div className="fb-row">
      <input hidden ref={file} type="file" accept="image/jpeg,image/png,image/webp" onChange={e => {
        const selected = e.target.files[0];
        e.target.value = "";
        if (selected) load(() => imageFromFile(selected));
      }}/>
      <button disabled={busy} type="button" onClick={() => file.current.click()}><ImagePlus/>Upload or paste</button>
      {navigator.mediaDevices?.getDisplayMedia && <button disabled={busy} type="button"
        onClick={e => { const panel = e.currentTarget.closest(".fb-overlay"); load(() => captureTab(panel)); }}>
        <Camera/>Capture tab</button>}
    </div>}
  </div>;
}
