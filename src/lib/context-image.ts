/** Keep the upload small enough for the image reader while preserving interface text. */
export async function prepareImage(file:File):Promise<Blob> {
  const bitmap=await createImageBitmap(file);
  try {
    const scale=Math.min(1,1568/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d');
    if(!ctx) throw new Error('Could not read this image.');
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b ? resolve(b) : reject(new Error('Could not read this image.')),'image/webp',0.9));
    if(blob.size>5*1024*1024) throw new Error('Choose an image smaller than 5 MB after resizing.');
    return blob;
  } finally {bitmap.close();}
}
