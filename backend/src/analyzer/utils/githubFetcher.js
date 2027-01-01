import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import AdmZip from 'adm-zip';

export function parseGitHubRepoUrl(repoUrl) {
  let url;
  try {
    url = new URL(repoUrl);
  } catch {
    throw new Error('Invalid GitHub repository URL.');
  }

  if (!['github.com', 'www.github.com'].includes(url.hostname)) {
    throw new Error('Only public github.com repositories are supported.');
  }

  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.length < 2) {
    throw new Error('GitHub repository URL must include an owner and repository.');
  }

  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/, '');
  if (!owner || !repo) {
    throw new Error('Invalid GitHub repository URL.');
  }

  const ref = segments[2] === 'tree' ? segments.slice(3).join('/') : null;
  return { owner, repo, ref };
}

export async function fetchGitHubRepo(repoUrl, { workDir, maxBytes = 50 * 1024 * 1024 } = {}) {
  const { owner, repo, ref } = parseGitHubRepoUrl(repoUrl);

  const metadataResponse = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Codebase-X-Ray',
    },
  });
  if (!metadataResponse.ok) {
    if (metadataResponse.status === 404) {
      throw Object.assign(new Error('GitHub repository not found or is not public.'), { status: 404 });
    }
    throw Object.assign(new Error(`GitHub metadata request failed (${metadataResponse.status}).`), {
      status: metadataResponse.status === 403 ? 502 : metadataResponse.status,
    });
  }

  const metadata = await metadataResponse.json();
  const selectedRef = ref || metadata.default_branch;
  if (!selectedRef) {
    throw new Error('Could not determine the repository default branch.');
  }

  const archiveUrl = `https://api.github.com/repos/${owner}/${repo}/zipball/${encodeURIComponent(selectedRef)}`;
  const archiveResponse = await fetch(archiveUrl, {
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Codebase-X-Ray',
    },
    redirect: 'follow',
  });
  if (!archiveResponse.ok) {
    throw Object.assign(new Error(`Could not download repository (${archiveResponse.status}).`), {
      status: archiveResponse.status === 404 ? 404 : 502,
    });
  }

  const contentLength = Number(archiveResponse.headers.get('content-length') || 0);
  if (contentLength > maxBytes) {
    throw Object.assign(new Error('GitHub repository archive exceeds the upload size limit.'), { status: 413 });
  }

  const archiveBuffer = Buffer.from(await archiveResponse.arrayBuffer());
  if (archiveBuffer.length > maxBytes) {
    throw Object.assign(new Error('GitHub repository archive exceeds the upload size limit.'), { status: 413 });
  }

  if (workDir) {
    await fs.mkdir(path.resolve(workDir), { recursive: true });
  }
  const tempBase = workDir
    ? await fs.mkdtemp(path.join(path.resolve(workDir), 'github-'))
    : await fs.mkdtemp(path.join(os.tmpdir(), 'codebase-xray-'));

  const zip = new AdmZip(archiveBuffer);
  zip.extractAllTo(tempBase, true);

  const entries = await fs.readdir(tempBase, { withFileTypes: true });
  const sourceDir = entries.length === 1 && entries[0].isDirectory()
    ? path.join(tempBase, entries[0].name)
    : tempBase;

  return {
    sourceDir,
    tempDir: tempBase,
    owner,
    repo,
    ref: selectedRef,
  };
}

export async function cleanupGitHubRepo(repo) {
  if (!repo?.tempDir) return;
  await fs.rm(repo.tempDir, { recursive: true, force: true });
}
