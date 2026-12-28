// Microphone recording for shadowing and 3/2/1 (kept in memory only, never uploaded).
export const canRecord = typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;

const live = new Set();
/** Leaving a page switches the microphone off. */
export const abortRecording = () => (live.forEach((s) => s.getTracks().forEach((t) => t.stop())), live.clear());

export async function startRecording() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  live.add(stream);
  const rec = new MediaRecorder(stream);
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.start();
  return () =>
    new Promise((resolve) => {
      const end = () => {
        stream.getTracks().forEach((t) => t.stop());
        live.delete(stream);
        resolve(URL.createObjectURL(new Blob(chunks, { type: rec.mimeType || 'audio/mp4' })));
      };
      if (rec.state === 'inactive') return end(); // the browser stopped it already
      rec.onstop = end;
      rec.stop();
    });
}
