// Time estimates. Copying and checking run at different speeds, so each is measured separately.
(function (root) {
  const MB = 1024 ** 2;
  // Typical real speeds in MB/s, used only until the actual speed has been measured.
  const typical = (v) => !v ? 150 : v.media === 'HDD' ? 130 : v.media !== 'SSD' ? 150 : v.bus === 'NVMe' ? 1000 : 420;
  const guessRates = (from, to) => ({ copy: Math.min(typical(from), typical(to)) * MB / 1000, verify: typical(to) * MB / 1000 }); // bytes per ms
  const guess = (from, to, bytes) => { const r = guessRates(from, to); return bytes / r.copy + bytes / r.verify; };

  function tracker(rates) {
    const seen = { copy: { bytes: 0, ms: 0 }, verify: { bytes: 0, ms: 0 } };
    let last = null;
    const rate = (phase) => seen[phase].ms >= 3000 && seen[phase].bytes ? seen[phase].bytes / seen[phase].ms : rates[phase];
    // Takes a progress message and the time; returns the milliseconds left.
    return (p, now) => {
      if (last && seen[last.phase]) seen[last.phase].ms += now - last.now;
      const s = seen[p.phase];
      if (s) {
        s.bytes += p.done - (last && last.phase === p.phase && last.name === p.name ? last.done : 0);
        if (s.ms > 30000) { s.ms *= .8; s.bytes *= .8; } // favour recent speed
      }
      last = { phase: p.phase, name: p.name, done: p.done, now };
      const here = p.total - p.done;
      const copyLeft = p.rest + (p.phase === 'copy' ? here : 0);
      const verifyLeft = p.rest + (p.phase === 'copy' ? p.total : p.phase === 'verify' ? here : 0);
      return copyLeft / rate('copy') + verifyLeft / rate('verify');
    };
  }
  const api = { guess, guessRates, tracker };
  if (typeof module !== 'undefined') module.exports = api; else root.eta = api;
})(this);
