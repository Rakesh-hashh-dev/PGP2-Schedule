export function encodeScreenshot(source, width, height) {
  if (!width || !height) throw new Error("Empty image");
  const canvas = document.createElement("canvas");
  for (const edge of [1600, 1200, 900, 640]) {
    const ratio = Math.min(1, edge / Math.max(width, height));
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const image = canvas.toDataURL("image/jpeg", .84);
    if (image.startsWith("data:image/jpeg;base64,") && image.length <= 699000) return image;
  }
  throw new Error("Image too large");
}

export async function imageFromFile(file) {
  if (!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size > 12582912) {
    throw new Error("Choose a PNG, JPEG or WebP image up to 12 MB.");
  }
  const bitmap = await createImageBitmap(file);
  try { return encodeScreenshot(bitmap, bitmap.width, bitmap.height); }
  finally { bitmap.close(); }
}

export async function captureTab(panel) {
  const stream = await navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: "browser" }, audio: false, preferCurrentTab: true });
  try {
    if (stream.getVideoTracks()[0]?.getSettings().displaySurface !== "browser") {
      throw new Error("Choose a browser tab to capture.");
    }
    panel.style.visibility = "hidden";
    const video = document.createElement("video");
    video.muted = true;
    video.srcObject = stream;
    await video.play();
    await new Promise(resolve => setTimeout(resolve, 350));
    return encodeScreenshot(video, video.videoWidth, video.videoHeight);
  } finally {
    stream.getTracks().forEach(track => track.stop());
    panel.style.visibility = "";
  }
}
