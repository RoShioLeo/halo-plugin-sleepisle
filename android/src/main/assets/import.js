// Evaluated only in the top-level SleepIsle document. No Java object is exposed.
({ home, token, kind, count }) => {
  if (window !== top || location.origin + location.pathname !== home) return false;
  const key = 'sleepIsle_' + token;
  if (window[key]) return true;
  window[key] = 'pending';
  (async () => {
    const inbox = await import(home + 'core/share-inbox.js');
    const { sharedImages, SHARE_KINDS } = await import(home + 'core/share-import.js');
    if (!SHARE_KINDS.includes(kind)) throw Error();
    const files = [];
    for (let i = 0; i < count; i++) {
      const response = await fetch(home + '.android/' + token + '/' + i, {
        cache: 'no-store', credentials: 'omit', redirect: 'error'
      });
      if (!response.ok) throw Error();
      const blob = await response.blob();
      const name = 'sleepisle-' + (i + 1) + (blob.type === 'image/png' ? '.png' : '.jpg');
      files.push(new File([blob], name, { type: blob.type }));
    }
    const id = await inbox.saveSharedBatch(await sharedImages(files));
    await inbox.changeSharedKind(id, kind);
    window[key] = id;
  })().catch(() => { window[key] = 'error'; });
  return true;
}
