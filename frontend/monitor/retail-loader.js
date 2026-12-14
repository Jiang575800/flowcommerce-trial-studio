// Studio loads this archive on explicit request, never for live store records.
// A classic script works over HTTP and when opening dist/public via file://.
(() => {
  let pending;
  window.loadRetailSnapshot = () => {
    if (window.FlowPublicSnapshot) return Promise.resolve();
    return pending ??= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'studio/retail-snapshot.js';
      const failed = () => {
        script.remove();
        reject(Error('Retail snapshot unavailable'));
      };
      script.onerror = failed;
      script.onload = () => {
        const data = window.FlowPublicSnapshot;
        if (!data?.dates?.length || !data.products?.length || !data.productDaily) {
          delete window.FlowPublicSnapshot;
          failed();
          return;
        }
        script.remove();
        resolve();
      };
      document.head.append(script);
    }).finally(() => { pending = null; });
  };
})();
