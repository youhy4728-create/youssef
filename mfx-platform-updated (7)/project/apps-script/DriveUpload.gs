/**
 * DriveUpload.gs
 * Handles uploading base64 file payloads sent from the Express backend
 * into a Google Drive folder, making them link-shareable, and returning
 * the link. Also handles deleting a file when it's replaced.
 *
 * Set the target folder ID once in the Settings sheet (key: driveUploadFolderId).
 * If left blank, files upload to Drive root.
 */

function getUploadFolder_() {
  const settings = dbGetAll('Settings');
  const folderSetting = settings.find(function (s) { return s.key === 'driveUploadFolderId'; });
  const folderId = folderSetting ? folderSetting.value : '';
  if (folderId) {
    try {
      return DriveApp.getFolderById(folderId);
    } catch (e) {
      // fall through to root if the configured id is invalid
    }
  }
  return DriveApp.getRootFolder();
}

/**
 * payload: { filename, mimeType, base64Data, subfolder ('videos'|'books'|'images') }
 * Returns: { driveFileId, driveUrl }
 */
function driveUploadFile(payload) {
  const rootFolder = getUploadFolder_();
  let targetFolder = rootFolder;

  if (payload.subfolder) {
    const existing = rootFolder.getFoldersByName(payload.subfolder);
    targetFolder = existing.hasNext() ? existing.next() : rootFolder.createFolder(payload.subfolder);
  }

  const bytes = Utilities.base64Decode(payload.base64Data);
  const blob = Utilities.newBlob(bytes, payload.mimeType, payload.filename);
  const file = targetFolder.createFile(blob);

  // Make it viewable by anyone with the link (teacher never has to touch Drive)
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  // Turn off Drive's own "Download / Print / Copy" buttons for viewers.
  // This is the ONE protection here that's actually real (everything the
  // frontend adds — watermark, disabled right-click, etc. — is only a
  // deterrent, not a real block). This needs the "Drive API" advanced
  // service enabled in the Apps Script project (Services -> + -> Drive
  // API); if it isn't enabled, this silently no-ops and the file is still
  // uploaded and shared, just without this extra protection.
  if (payload.restrictDownload) {
    try {
      Drive.Files.update({ viewersCanCopyContent: false }, file.getId());
    } catch (e) {
      // Advanced Drive API not enabled — upload still succeeds either way.
    }
  }

  return {
    driveFileId: file.getId(),
    driveUrl: file.getUrl(),
    downloadUrl: 'https://drive.google.com/uc?export=download&id=' + file.getId(),
    previewUrl: 'https://drive.google.com/file/d/' + file.getId() + '/preview'
  };
}

/** Deletes (trashes) a Drive file by id. Used when a video/book is replaced or removed. */
function driveDeleteFile(fileId) {
  if (!fileId) return false;
  try {
    const file = DriveApp.getFileById(fileId);
    file.setTrashed(true);
    return true;
  } catch (e) {
    return false;
  }
}
