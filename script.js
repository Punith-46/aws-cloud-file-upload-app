const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const fileList = document.getElementById('fileList');
const uploadCount = document.getElementById('uploadCount');
const manageBucketsBtn = document.getElementById('manageBucketsBtn');
const bucketPanel = document.getElementById('bucketPanel');
const bucketName = document.getElementById('bucketName');
const bucketRegion = document.getElementById('bucketRegion');
const bucketMode = document.getElementById('bucketMode');
const authCard = document.getElementById('authCard');
const dashboardCard = document.getElementById('dashboardCard');
const dashboardUploadPanel = document.getElementById('dashboardUploadPanel');
const registerForm = document.getElementById('registerForm');
const loginForm = document.getElementById('loginForm');
const logoutBtn = document.getElementById('logoutBtn');
const welcomePill = document.getElementById('welcomePill');
const topbar = document.getElementById('topbar');
const statStorageUsed = document.getElementById('statStorageUsed');
const statUploadedFiles = document.getElementById('statUploadedFiles');
const statUsers = document.getElementById('statUsers');
const historyPanel = document.getElementById('historyPanel');
const historyTableBody = document.getElementById('historyTableBody');
const historyCount = document.getElementById('historyCount');

const formatBytes = (bytes) => {
  if (!bytes) {
    return '0 MB';
  }

  const mb = bytes / (1024 * 1024);
  if (mb >= 1) {
    return `${mb.toFixed(2)} MB`;
  }

  return `${bytes} bytes`;
};

const setLoggedInState = (user) => {
  topbar.classList.remove('hidden');
  authCard.classList.add('hidden');
  dashboardCard.classList.remove('hidden');
  dashboardUploadPanel.classList.remove('hidden');
  historyPanel.classList.remove('hidden');
  welcomePill.textContent = `Signed in as ${user.username}`;
  dropZone.dataset.enabled = 'true';
  fileInput.dataset.enabled = 'true';
  loadDashboardStats();
  loadMyUploads();
};

const setLoggedOutState = () => {
  topbar.classList.add('hidden');
  authCard.classList.remove('hidden');
  dashboardCard.classList.add('hidden');
  dashboardUploadPanel.classList.add('hidden');
  historyPanel.classList.add('hidden');
  welcomePill.textContent = 'Not signed in';
  delete dropZone.dataset.enabled;
  delete fileInput.dataset.enabled;
  historyTableBody.innerHTML = '';
};

const getCurrentUser = async () => {
  try {
    const response = await fetch('/me', {
      credentials: 'same-origin'
    });

    if (!response.ok) {
      setLoggedOutState();
      return null;
    }

    const payload = await response.json();
    if (payload.authenticated) {
      setLoggedInState(payload.user);
      return payload.user;
    }

    setLoggedOutState();
    return null;
  } catch (error) {
    console.error(error);
    setLoggedOutState();
    return null;
  }
};

const loadBucketInfo = async () => {
  try {
    const response = await fetch('/bucket-info', {
      credentials: 'same-origin'
    });
    const payload = await response.json();

    bucketName.textContent = payload.bucketName || 'Not configured';
    bucketRegion.textContent = payload.region || 'Not configured';
    bucketMode.textContent = payload.mode || 'Local Demo';
  } catch (error) {
    console.error(error);
  }
};

const loadDashboardStats = async () => {
  try {
    const response = await fetch('/dashboard-stats', {
      credentials: 'same-origin'
    });
    const payload = await response.json();

    if (!response.ok) {
      throw new Error(payload.error || 'Unable to load stats');
    }

    statStorageUsed.textContent = formatBytes(payload.totalStorageUsed);
    statUploadedFiles.textContent = payload.totalUploadedFiles;
    statUsers.textContent = payload.totalUsers;
  } catch (error) {
    console.error(error);
  }
};

const loadMyUploads = async () => {
  try {
    const response = await fetch('/my-uploads', {
      credentials: 'same-origin'
    });
    const payload = await response.json();

    if (!response.ok) {
      throw new Error(payload.error || 'Unable to load uploads');
    }

    historyTableBody.innerHTML = '';
    historyCount.textContent = `${payload.uploads.length} record${payload.uploads.length === 1 ? '' : 's'}`;

    if (!payload.uploads.length) {
      historyTableBody.innerHTML = `
        <tr>
          <td colspan="7" class="empty-history">No uploads yet.</td>
        </tr>
      `;
      return;
    }

    payload.uploads.forEach((row) => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${row.user_id || 'N/A'}</td>
        <td>${row.username || 'N/A'}</td>
        <td>${row.filename || 'N/A'}</td>
        <td>${row.upload_date || 'N/A'}</td>
        <td>${formatBytes(row.file_size)}</td>
        <td><a href="${row.s3_url}" target="_blank" rel="noopener noreferrer">Open URL</a></td>
        <td>
          <div class="action-buttons">
            <button class="action-btn preview-btn" data-url="${row.s3_url}">Preview</button>
            <a class="action-btn download-btn" href="${row.s3_url}" download="${row.filename || 'download'}">Download</a>
            <button class="action-btn delete-btn" data-id="${row.id}">Delete</button>
          </div>
        </td>
      `;
      historyTableBody.appendChild(tr);
    });
  } catch (error) {
    console.error(error);
  }
};

manageBucketsBtn.addEventListener('click', async () => {
  bucketPanel.classList.toggle('hidden');
  await loadBucketInfo();
});

registerForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const payload = {
    fullName: document.getElementById('fullName').value,
    username: document.getElementById('registerUsername').value,
    password: document.getElementById('registerPassword').value
  };

  const response = await fetch('/register', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload)
  });

  const result = await response.json();
  if (!response.ok) {
    alert(result.error || 'Registration failed');
    return;
  }

  alert(`Account created for ${result.user.username}`);
  registerForm.reset();
  setLoggedInState(result.user);
});

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();

  const payload = {
    username: document.getElementById('loginUsername').value,
    password: document.getElementById('loginPassword').value
  };

  const response = await fetch('/login', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    credentials: 'same-origin',
    body: JSON.stringify(payload)
  });

  const result = await response.json();
  if (!response.ok) {
    alert(result.error || 'Login failed');
    return;
  }

  alert(`Welcome back, ${result.user.username}`);
  loginForm.reset();
  setLoggedInState(result.user);
});

logoutBtn.addEventListener('click', async () => {
  await fetch('/logout', {
    method: 'POST',
    credentials: 'same-origin'
  });
  setLoggedOutState();
});

const requestSignedUrl = async (file) => {
  const response = await fetch('/upload-url', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json'
    },
    credentials: 'same-origin',
    body: JSON.stringify({
      fileName: file.name,
      contentType: file.type || 'application/octet-stream'
    })
  });

  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || payload.message || 'Unable to obtain signed upload URL');
  }

  return payload;
};

const uploadFiles = async (files) => {
  const entries = Array.from(files);

  if (!entries.length) {
    return;
  }

  const emptyState = fileList.querySelector('.empty-state');
  if (emptyState) {
    emptyState.remove();
  }

  uploadCount.textContent = `${entries.length} file${entries.length > 1 ? 's' : ''}`;

  for (const [index, file] of entries.entries()) {
    const item = document.createElement('div');
    item.className = 'file-item';

    const progressId = `progress-${Date.now()}-${index}`;

    item.innerHTML = `
      <div class="file-meta">
        <div>
          <div class="file-name">${file.name}</div>
          <div class="file-size">${(file.size / 1024 / 1024).toFixed(2)} MB</div>
        </div>
        <div class="file-status">Queued</div>
      </div>
      <div class="progress-bar"><span id="${progressId}"></span></div>
    `;

    fileList.prepend(item);

    const status = item.querySelector('.file-status');
    const bar = item.querySelector(`#${progressId}`);
    bar.style.width = '5%';
    status.textContent = 'Requesting URL';

    try {
      const payload = await requestSignedUrl(file);

      if (payload.uploadMode === 'local') {
        status.textContent = 'Saving locally';
        const formData = new FormData();
        formData.append('file', file);

        const localResponse = await fetch('/local-upload', {
          method: 'POST',
          body: formData,
          credentials: 'same-origin'
        });

        const localResult = await localResponse.json();
        if (!localResponse.ok) {
          throw new Error(localResult.error || 'Local upload failed');
        }

        status.textContent = 'Saved locally';
        bar.style.width = '100%';
        await loadDashboardStats();
        await loadMyUploads();
        return;
      }

      status.textContent = 'Uploading to AWS';
      const formData = new FormData();
      formData.append('file', file);

      const response = await fetch('/aws-upload', {
        method: 'POST',
        body: formData,
        credentials: 'same-origin'
      });

      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || 'AWS upload failed');
      }

      status.textContent = result.message || 'Uploaded';
      bar.style.width = '100%';
      await loadDashboardStats();
      await loadMyUploads();
    } catch (error) {
      status.textContent = 'Failed';
      bar.style.width = '0%';
      console.error(error);
      alert(error.message || 'Upload failed');
    }
  }
};

['dragenter', 'dragover'].forEach((eventName) => {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.add('dragover');
  });
});

['dragleave', 'drop'].forEach((eventName) => {
  dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    dropZone.classList.remove('dragover');
  });
});

dropZone.addEventListener('drop', (event) => {
  if (!dropZone.dataset.enabled) {
    alert('Please login to upload files.');
    return;
  }
  uploadFiles(event.dataTransfer.files);
});

fileInput.addEventListener('change', (event) => {
  if (!fileInput.dataset.enabled) {
    alert('Please login to upload files.');
    return;
  }
  uploadFiles(event.target.files);
  fileInput.value = '';
});

historyTableBody.addEventListener('click', async (event) => {
  const target = event.target;

  if (target.classList.contains('preview-btn')) {
    const url = target.dataset.url;
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  if (target.classList.contains('delete-btn')) {
    const recordId = target.dataset.id;
    const response = await fetch(`/uploads/${recordId}`, {
      method: 'DELETE',
      credentials: 'same-origin'
    });
    const payload = await response.json();

    if (!response.ok) {
      alert(payload.error || 'Unable to delete file');
      return;
    }

    alert(payload.message || 'Deleted');
    await loadDashboardStats();
    await loadMyUploads();
  }
});

if (!fileList.children.length) {
  const empty = document.createElement('div');
  empty.className = 'empty-state';
  empty.textContent = 'No files uploaded yet. Add your first file to begin.';
  fileList.appendChild(empty);
}

setLoggedOutState();
