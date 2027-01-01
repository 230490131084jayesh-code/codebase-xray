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

export async function fetchGitHubRepo(repoUrl, {
  workDir,
  maxBytes = 50 * 1024 * 1024,
  githubToken: requestToken,
} = {}) {
  const { owner, repo, ref } = parseGitHubRepoUrl(repoUrl);
  let token = requestToken || process.env.GITHUB_TOKEN || null;
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'Codebase-X-Ray',
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  let selectedRef;
  let commit;
  let archiveBuffer;
  try {
    const metadataResponse = await fetch(`https://api.github.com/repos/${owner}/${repo}`, { headers });
    if (!metadataResponse.ok) {
      if (metadataResponse.status === 404) {
        throw Object.assign(new Error('GitHub repository not found or is not accessible with this token.'), { status: 404 });
      }
      throw Object.assign(new Error(`GitHub metadata request failed (${metadataResponse.status}).`), {
        status: metadataResponse.status === 403 ? 502 : metadataResponse.status,
      });
    }

    const metadata = await metadataResponse.json();
    selectedRef = ref || metadata.default_branch;
    if (!selectedRef) {
      throw new Error('Could not determine the repository default branch.');
    }

    const archiveUrl = `https://api.github.com/repos/${owner}/${repo}/zipball/${encodeURIComponent(selectedRef)}`;
    const [archiveResponse, commitResponse] = await Promise.all([
      fetch(archiveUrl, { headers, redirect: 'manual' }),
      fetch(`https://api.github.com/repos/${owner}/${repo}/commits/${encodeURIComponent(selectedRef)}`, { headers }),
    ]);

    let downloadableArchive = archiveResponse;
    if (archiveResponse.status >= 300 && archiveResponse.status < 400) {
      const location = archiveResponse.headers.get('location');
      if (!location) {
        throw Object.assign(new Error('GitHub archive response did not include a download location.'), { status: 502 });
      }
      const downloadUrl = new URL(location, archiveUrl);
      if (downloadUrl.hostname !== 'codeload.github.com') {
        throw Object.assign(new Error('GitHub returned an unexpected repository archive host.'), { status: 502 });
      }
      downloadableArchive = await fetch(downloadUrl, { headers, redirect: 'follow' });
    }

    if (!downloadableArchive.ok) {
      throw Object.assign(new Error(`Could not download repository (${downloadableArchive.status}).`), {
        status: downloadableArchive.status === 404 ? 404 : 502,
      });
    }
    if (!commitResponse.ok) {
      throw Object.assign(new Error(`Could not resolve repository commit (${commitResponse.status}).`), {
        status: commitResponse.status === 404 ? 404 : 502,
      });
    }

    const contentLength = Number(downloadableArchive.headers.get('content-length') || 0);
    if (contentLength > maxBytes) {
      throw Object.assign(new Error('GitHub repository archive exceeds the upload size limit.'), { status: 413 });
    }
    archiveBuffer = Buffer.from(await downloadableArchive.arrayBuffer());
    if (archiveBuffer.length > maxBytes) {
      throw Object.assign(new Error('GitHub repository archive exceeds the upload size limit.'), { status: 413 });
    }
    commit = await commitResponse.json();
  } finally {
    token = null;
    requestToken = null;
    delete headers.Authorization;
  }

  if (workDir) {
    await fs.mkdir(path.resolve(workDir), { recursive: true });
  }
  const tempBase = workDir
    ? await fs.mkdtemp(path.join(path.resolve(workDir), 'github-'))
    : await fs.mkdtemp(path.join(os.tmpdir(), 'codebase-xray-'));

  try {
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
      commitHash: commit.sha,
      repositoryUrl: `https://github.com/${owner}/${repo}`,
    };
  } catch (error) {
    await fs.rm(tempBase, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    throw error;
  }
}

export async function cleanupGitHubRepo(repo) {
  if (!repo?.tempDir) return;
  await fs.rm(repo.tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
