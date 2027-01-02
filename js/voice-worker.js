// Worker da voz: o motor Vosk com um acréscimo, avisar quanto do pacote de voz já baixou.
const fetchFile = self.fetch.bind(self);

self.fetch = async (input, init) => {
  const res = await fetchFile(input, init);
  const total = Number(res.headers.get('Content-Length'));
  if (!res.ok || !res.body || !total || !String(input?.url || input).endsWith('.bin')) return res;
  let loaded = 0;
  let sent = 0;
  const report = (progress) => {
    sent = progress;
    self.postMessage({ event: 'progress', progress });
  };
  report(0);
  const body = res.body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      loaded += chunk.byteLength;
      const progress = Math.min(1, loaded / total);
      if (progress - sent >= 0.01 || progress === 1) report(progress);
      controller.enqueue(chunk);
    },
  }));
  return new Response(body, { status: res.status, headers: res.headers });
};

importScripts('../vendor/vosk/vosk-worker.js');
