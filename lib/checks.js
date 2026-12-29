const { letterOf, pagefileStatus } = require('./windows');

const GB = 1024 ** 3;

// Combines what is known about both disks into one verdict, used by the UI and again before a move.
function evaluate({ guide, sys, gameDir, destRoot, moveBytes, includesCore }) {
  const find = (p) => (p && sys.volumes.find((v) => v.letter === letterOf(p))) || null;
  const source = find(gameDir);
  const dest = find(destRoot);
  const problems = [];
  const warnings = [];
  const minMB = guide.minPagefileGB * 1024;
  const status = (v) => v && pagefileStatus(sys, v.letter, minMB);
  const pagefiles = { source: status(source), dest: status(dest) };
  const linkable = (v) => ['NTFS', 'ReFS'].includes(v.fs);
  // The guide asks for 80 GB before the move, and 20 GB left over for shaders after it.
  let needed = Math.max(includesCore ? guide.minFreeGB * GB : 0, moveBytes + guide.shaderSpaceGB * GB);

  const drive = (v) => `${v.letter}:`;
  const problem = (key, params = {}) => problems.push({ key, params });
  const warn = (key, params = {}) => warnings.push({ key, params });

  if (!source) problem('srcLetter');
  if (destRoot && !dest) problem('destLetter');
  if (source && !linkable(source)) problem('srcFormat', { d: drive(source), fs: source.fs || '?' });
  if (source && dest) {
    if (source.letter === dest.letter) problem('sameDrive');
    else if (source.disk === dest.disk) warn('sameDisk', { a: drive(source), b: drive(dest) });
    if (!linkable(dest)) problem('destFormat', { d: drive(dest), fs: dest.fs || '?' });
    if (dest.media === 'HDD') warn('destHdd', { d: drive(dest) });
    if (source.media === 'SSD') warn('srcSsd', { d: drive(source) });
    // A page file that is set but not created yet takes its space at the next restart.
    const pf = pagefiles.dest;
    if (pf.pendingRestart) needed += (pf.mb - pf.currentMB) * 1024 ** 2;
    if (dest.free < needed) problem('noSpace', { d: drive(dest), free: (dest.free / GB).toFixed(1), need: Math.ceil(needed / GB) });
  }
  return { source, dest, pagefiles, needed, moveBytes, problems, warnings, ready: !!(source && dest) && !problems.length };
}

module.exports = { evaluate, GB };
