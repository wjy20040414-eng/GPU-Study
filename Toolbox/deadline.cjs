'use strict';

// Abort cooperative work and independently release the request handler even
// when an in-flight dependency never settles. Keep the timer strongly held.
async function withDeadline(work, parent, ms) {
  parent.throwIfAborted();
  const controller = new AbortController();
  let timer, cancel;
  const until = new Promise((_, reject) => {
    const stop = reason => {
      reject(reason);
      controller.abort(reason);
    };
    cancel = () => stop(parent.reason);
    parent.addEventListener('abort', cancel, { once: true });
    timer = setTimeout(() => stop(new DOMException('Local answer deadline reached', 'TimeoutError')), ms);
  });
  try {
    return await Promise.race([until, Promise.resolve().then(() => {
      controller.signal.throwIfAborted();
      return work(controller.signal);
    })]);
  } finally {
    clearTimeout(timer);
    parent.removeEventListener('abort', cancel);
  }
}
module.exports = { withDeadline };
