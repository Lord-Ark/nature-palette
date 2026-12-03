const path = require('path');
const crypto = require('crypto');

function getUploadFileName(file) {
  if (!file || typeof file.name !== 'string') {
    return '';
  }

  const clientName = path.posix.basename(file.name.replace(/\\/g, '/'));
  const extension = path.extname(clientName);
  const stem = path.basename(clientName, extension);

  return stem + '-' + crypto.randomBytes(16).toString('hex') + extension;
}

exports.uploadFileToServer = function(file,callBackFun) {
  const uploadPath = path.join(path.dirname(__dirname), 'uploads', getUploadFileName(file));

  file.mv(uploadPath, callBackFun);

  return path.resolve(path.normalize(uploadPath));
};
