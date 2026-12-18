const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const Module = require('module');
const fileFactory = require('../lib/fileFactory');
const isEligibleRequest = require('../lib/isEligibleRequest');
const memHandler = require('../lib/memHandler');
const tempFileHandler = require('../lib/tempFileHandler');
const { buildFields, parseFileName, uriDecodeFileName } = require('../lib/utilities');
const uploadHelper = require('../helpers/uploadHelper');
const { parseJsonArray } = require('../helpers/requestHelper');

const repoDir = path.resolve(__dirname, '..');
const serverSource = fs.readFileSync(path.join(repoDir, 'server.js'), 'utf8');
const wwwSource = fs.readFileSync(path.join(repoDir, 'bin/www'), 'utf8');

const memoryUploadHandler = memHandler({}, 'dataset', 'sample.csv');
memoryUploadHandler.dataHandler(Buffer.from('value'));
memoryUploadHandler.complete();
const expectedUploadHash = '2063c1608d6e0baf80249c42e2be5804';

assert.deepStrictEqual(
  buildFields(buildFields(null, 'notes', ''), 'notes', 'second'),
  { notes: ['', 'second'] },
  'repeated fields should retain an empty first value'
);

const prototypeNamedFields = buildFields(null, '__proto__', { safe: true });
assert.strictEqual(
  Object.getPrototypeOf(prototypeNamedFields),
  Object.prototype,
  'prototype-named fields should not change the result prototype'
);
assert.deepStrictEqual(
  prototypeNamedFields.__proto__,
  { safe: true },
  'prototype-named fields should be stored as ordinary own properties'
);

assert.deepStrictEqual(
  parseJsonArray('["first-id","second-id"]'),
  ['first-id', 'second-id'],
  'search result selections should parse valid JSON arrays'
);
for (const invalidSelection of [undefined, '', '{"id":"first-id"}', '[invalid']) {
  assert.strictEqual(
    parseJsonArray(invalidSelection),
    null,
    'malformed search result selections should be rejected safely'
  );
}
assert.strictEqual(memoryUploadHandler.getHash(), expectedUploadHash);
assert.strictEqual(
  memoryUploadHandler.getHash(),
  expectedUploadHash,
  'memory upload checksums should be stable across repeated reads'
);

assert.match(
  serverSource,
  /if \(require\.main === module\) \{/,
  'server.js should only bind a listener when executed directly'
);

assert.match(
  wwwSource,
  /require\('\.\.\/server'\)/,
  'bin/www should create its HTTP server from server.js'
);

assert.strictEqual(
  isEligibleRequest({
    method: 'POST'
  }),
  false,
  'requests without a headers object should be skipped safely'
);

assert.strictEqual(
  isEligibleRequest({
    method: 'POST',
    headers: {
      'content-length': '12'
    }
  }),
  false,
  'requests without a content-type header should be skipped safely'
);

assert.strictEqual(
  isEligibleRequest({
    method: 'POST',
    headers: {
      'content-length': '12',
      'content-type': 'multipart/form-data; boundary=abc123'
    }
  }),
  true,
  'multipart POST requests with a body should remain eligible'
);

assert.strictEqual(
  isEligibleRequest({
    method: 'POST',
    headers: {
      'content-length': ['12'],
      'content-type': ['multipart/form-data; boundary=abc123']
    }
  }),
  true,
  'multipart requests with array header values should remain eligible'
);

assert.strictEqual(
  isEligibleRequest({
    method: 'POST',
    headers: {
      'content-length': '0 ',
      'content-type': 'multipart/form-data; boundary=abc123'
    }
  }),
  false,
  'multipart requests with a zero content-length should be skipped even with trailing whitespace'
);

for (const invalidContentLength of [
  'Infinity',
  '0x10',
  '1.5',
  '9007199254740993',
  1.5,
  Number.MAX_SAFE_INTEGER + 1
]) {
  assert.strictEqual(
    isEligibleRequest({
      method: 'POST',
      headers: {
        'content-length': invalidContentLength,
        'content-type': 'multipart/form-data; boundary=abc123'
      }
    }),
    false,
    'multipart requests with malformed content-length values should be skipped'
  );
}

assert.strictEqual(
  isEligibleRequest({
    method: 'POST',
    headers: {
      'transfer-encoding': '',
      'content-type': 'multipart/form-data; boundary=abc123'
    }
  }),
  false,
  'multipart requests without a meaningful transfer-encoding value should be skipped safely'
);

assert.strictEqual(
  isEligibleRequest({
    method: 'POST',
    headers: {
      'transfer-encoding': ['', 'chunked'],
      'content-type': ['text/plain', 'multipart/form-data; boundary=abc123']
    }
  }),
  true,
  'multipart requests should accept meaningful values from repeated header arrays'
);

assert.strictEqual(
  isEligibleRequest({
    method: 'POST',
    headers: {
      'content-length': '12',
      'content-type': 'multipart/form-data ; boundary=abc123'
    }
  }),
  true,
  'multipart headers with optional whitespace before parameters should remain eligible'
);

assert.strictEqual(
  isEligibleRequest({
    method: 'POST',
    headers: {
      'content-length': '12',
      'content-type': 'multipart/form-data'
    }
  }),
  false,
  'multipart requests without a boundary should be skipped before upload parsing'
);

assert.strictEqual(
  isEligibleRequest({
    method: 'POST',
    headers: {
      'content-length': '12',
      'content-type': 'multipart/form-data; charset=utf-8; boundary=\"abc123\"'
    }
  }),
  true,
  'multipart requests with quoted boundaries should remain eligible'
);

assert.strictEqual(
  isEligibleRequest({
    method: 'get',
    headers: {
      'content-length': '12',
      'content-type': 'multipart/form-data; boundary=abc123'
    }
  }),
  false,
  'multipart GET requests should be rejected regardless of method casing'
);

assert.strictEqual(
  uriDecodeFileName(
    { uriDecodeFileNames: true },
    'field%20notes.csv'
  ),
  'field notes.csv',
  'valid URI-encoded filenames should still be decoded'
);

assert.doesNotThrow(
  () => uriDecodeFileName(
    { uriDecodeFileNames: true },
    'field%2-notes.csv'
  ),
  'malformed URI-encoded filenames should not crash request processing'
);

assert.strictEqual(
  uriDecodeFileName(
    { uriDecodeFileNames: true },
    'field%2-notes.csv'
  ),
  'field%2-notes.csv',
  'malformed URI-encoded filenames should fall back to the original filename'
);

assert.doesNotThrow(
  () => parseFileName(
    { safeFileNames: true, preserveExtension: true },
    undefined
  ),
  'safe filename parsing should skip missing multipart filenames without throwing'
);

assert.strictEqual(
  parseFileName(
    { safeFileNames: true, preserveExtension: true },
    undefined
  ),
  undefined,
  'safe filename parsing should preserve missing multipart filenames'
);

for (const suspiciousName of [
  '../../metadata.csv',
  '..\\\\..\\\\specimens.zip',
  'nested\\\\folder/notes.txt'
]) {
  let movedPath;
  const savedPath = uploadHelper.uploadFileToServer(
    {
      name: suspiciousName,
      mv: (targetPath) => {
        movedPath = targetPath;
      }
    },
    () => {}
  );

  assert.strictEqual(
    path.dirname(savedPath),
    path.join(repoDir, 'uploads'),
    'uploaded files should always be stored under the uploads directory'
  );
  assert.strictEqual(
    savedPath,
    movedPath,
    'upload helper should move files to the same path it reports back to callers'
  );
}

assert.match(
  path.basename(
    uploadHelper.uploadFileToServer(
      {
        name: '..\\\\nested/metadata.csv',
        mv: () => {}
      },
      () => {}
    )
  ),
  /^metadata-[a-f0-9]{32}\.csv$/,
  'upload helper should strip client paths and preserve the filename and extension'
);

const firstUploadPath = uploadHelper.uploadFileToServer(
  { name: 'metadata.csv', mv: () => {} },
  () => {}
);
const secondUploadPath = uploadHelper.uploadFileToServer(
  { name: 'metadata.csv', mv: () => {} },
  () => {}
);
assert.notStrictEqual(
  firstUploadPath,
  secondUploadPath,
  'uploads with the same client filename should not overwrite one another'
);
assert.strictEqual(path.extname(firstUploadPath), '.csv');

(async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nature-palette-file-mv-'));
  const targetPath = path.join(tempDir, 'nested', 'sample.txt');
  const upload = fileFactory(
    {
      buffer: Buffer.from('sample payload'),
      name: 'sample.txt',
      size: 14,
      encoding: '7bit',
      tempFilePath: '',
      truncated: false,
      mimetype: 'text/plain',
      hash: 'sample-hash'
    },
    {
      createParentPath: true,
      debug: true
    }
  );
  const originalLog = console.log;
  const logs = [];
  console.log = (message) => {
    logs.push(message);
  };

  try {
    await upload.mv(targetPath);

    assert.strictEqual(
      fs.readFileSync(targetPath, 'utf8'),
      'sample payload',
      'fileFactory should preserve uploaded buffer contents when moving files'
    );
  } finally {
    console.log = originalLog;
    fs.rmSync(tempDir, { recursive: true, force: true });
  }

  assert.ok(
    logs.includes(`Moving uploaded buffer to ${targetPath}`),
    'fileFactory should honor debug logging during mv operations'
  );
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

const loadSearchSubmissionController = () => {
  const filename = path.join(repoDir, 'controllers', 'searchSubmissionController.js');
  const controllerSource = fs.readFileSync(filename, 'utf8');
  const controllerModule = new Module(filename, module);
  const originalRequire = controllerModule.require.bind(controllerModule);

  controllerModule.filename = filename;
  controllerModule.paths = Module._nodeModulePaths(path.dirname(filename));
  controllerModule.require = (request) => {
    if (request === 'express') {
      return () => ({});
    }
    if (request === 'moment') {
      return {};
    }
    if (request === 'mongoose') {
      return { Types: { ObjectId: () => 'search-result-id' } };
    }
    if (request === 'uuid/v1') {
      return () => 'uuid-value';
    }
    if (request === 'json2csv') {
      return { Parser: function Parser() {} };
    }
    if (request === '../helpers/zipHelper') {
      return { zip: () => 'downloads/test.zip' };
    }
    if (request.startsWith('../models/')) {
      return {};
    }
    return originalRequire(request);
  };

  controllerModule._compile(controllerSource, filename);
  return controllerModule.exports;
};

const searchSubmissionController = loadSearchSubmissionController();

searchSubmissionController.extractSearchQueryFromReq({
  name: '  Jane Doe  ',
  institute: '  Herbarium  ',
  submissionId: '  SUB-42  '
}).then((query) => {
  assert.deepStrictEqual(
    query,
    {
      name: 'Jane Doe',
      institute: 'Herbarium',
      submissionId: 'SUB-42'
    },
    'submission search query extraction should trim the supported text fields'
  );
}).catch((error) => {
  console.error(error);
  process.exit(1);
});

const loadSearchTermsController = (searchTermModel) => {
  const filename = path.join(repoDir, 'controllers', 'searchtermscontroller.js');
  const controllerSource = fs.readFileSync(filename, 'utf8');
  const controllerModule = new Module(filename, module);
  const originalRequire = controllerModule.require.bind(controllerModule);

  controllerModule.filename = filename;
  controllerModule.paths = Module._nodeModulePaths(path.dirname(filename));
  controllerModule.require = (request) => {
    if (request === 'express') {
      return () => ({});
    }
    if (request === 'moment') {
      return {};
    }
    if (request === 'mongoose') {
      return {};
    }
    if (request === '../models/SearchTermModel') {
      return searchTermModel;
    }
    return originalRequire(request);
  };

  controllerModule._compile(controllerSource, filename);
  return controllerModule.exports;
};

(async () => {
  const renderedViews = [];
  const controller = loadSearchTermsController({
    find: async () => [{ Name: 'color', Enabled: true }],
    findOne: async () => null,
    create: () => {}
  });

  const res = {
    render: (view, locals) => {
      renderedViews.push({ view, locals });
    }
  };

  await controller.editSearchTerm(
    {
      body: { Id: 'missing-id', Placeholder: 'unused' },
      user: { id: 'user-1' }
    },
    res
  );

  await controller.deleteSearchTerm(
    {
      body: { Id: 'missing-id' },
      user: { id: 'user-1' }
    },
    res
  );

  assert.deepStrictEqual(
    renderedViews,
    [
      {
        view: 'searchTerms',
        locals: {
          searchTerms: [{ Name: 'color', Enabled: true }],
          error: 'Search Term Not Found!',
          user: { id: 'user-1' }
        }
      },
      {
        view: 'searchTerms',
        locals: {
          searchTerms: [{ Name: 'color', Enabled: true }],
          error: 'Search Term Not Found!',
          user: { id: 'user-1' }
        }
      }
    ],
    'missing search-term edits and deletes should render a recoverable error state'
  );
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

(async () => {
  const createCalls = [];
  const renderedViews = [];
  const editableTerm = {
    Placeholder: 'Original placeholder',
    Enabled: true,
    save: async function () {
      return this;
    }
  };
  const existingTerms = [{ Name: 'color', Enabled: true }];
  const controller = loadSearchTermsController({
    find: async () => existingTerms,
    findOne: async (query) => {
      if (query._id === 'existing-id') {
        return editableTerm;
      }

      if (query.Name === 'color') {
        return { Name: 'color', Enabled: true };
      }

      return null;
    },
    create: (payload, callback) => {
      createCalls.push(payload);
      callback(null, payload);
    }
  });

  const res = {
    render: (view, locals) => {
      renderedViews.push({ view, locals });
    }
  };

  await controller.addSearchTerm(
    {
      body: { Name: '  color  ', Placeholder: '  duplicate  ', isEnabled: 'on' },
      user: { id: 'user-2' }
    },
    res
  );

  await controller.addSearchTerm(
    {
      body: { Name: '  habitat  ', Placeholder: '  Habitat keyword  ' },
      user: { id: 'user-2' }
    },
    res
  );

  await controller.editSearchTerm(
    {
      body: { Id: 'existing-id', Placeholder: '  Updated placeholder  ' },
      user: { id: 'user-2' }
    },
    res
  );

  assert.deepStrictEqual(
    createCalls,
    [
      {
        Name: 'habitat',
        Placeholder: 'Habitat keyword',
        Enabled: false
      }
    ],
    'new search terms should be created with trimmed values and explicit disabled state when the checkbox is unset'
  );

  assert.strictEqual(
    editableTerm.Placeholder,
    'Updated placeholder',
    'editing a search term should trim placeholder whitespace before saving'
  );

  assert.strictEqual(
    editableTerm.Enabled,
    false,
    'editing a search term should disable it when the checkbox is absent from the form body'
  );

  assert.deepStrictEqual(
    renderedViews,
    [
      {
        view: 'searchTerms',
        locals: {
          searchTerms: existingTerms,
          error: 'Search Term Already Exists!',
          user: { id: 'user-2' }
        }
      },
      {
        view: 'searchTerms',
        locals: {
          searchTerms: existingTerms,
          error: null,
          user: { id: 'user-2' }
        }
      },
      {
        view: 'searchTerms',
        locals: {
          searchTerms: existingTerms,
          error: null,
          user: { id: 'user-2' }
        }
      }
    ],
    'search-term add and edit flows should render expected results after input normalization'
  );
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

const stubsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nature-palette-stubs-'));
const expressStubDir = path.join(stubsDir, 'express');
fs.mkdirSync(expressStubDir);
fs.writeFileSync(
  path.join(expressStubDir, 'index.js'),
  'module.exports = function express() { return {}; };'
);

const originalNodePath = process.env.NODE_PATH || '';
const nodePathEntries = originalNodePath ? `${stubsDir}${path.delimiter}${originalNodePath}` : stubsDir;
process.env.NODE_PATH = nodePathEntries;
Module._initPaths();

const verificationHelper = require('../helpers/dataVerificationModified');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nature-palette-meta-'));

const uploadValidationError = {};
assert.strictEqual(
  verificationHelper.verifyUploadRequest(
    {
      files: {
        rawFile: { name: 'SPECIMENS.ZIP' },
        metaFile: { name: 'metadata.CsV' }
      }
    },
    uploadValidationError
  ),
  true,
  'upload validation should accept supported file extensions regardless of case'
);
assert.strictEqual(
  uploadValidationError.details,
  '',
  'successful upload validation should leave the error details empty'
);

const blankFilenameMetaFile = path.join(tempDir, 'blank-filename.csv');
fs.writeFileSync(
  blankFilenameMetaFile,
  [
    'filename,datasource,uniqueid,genus,specificepithet,patch,lightangle1,lightangle2,probeangle1,probeangle2,replicate',
    ',F,U1,Genus,species,patch,1,2,3,4,1'
  ].join('\n')
);

const rowError = {};
let rowResult;
assert.doesNotThrow(
  () => {
    rowResult = verificationHelper.verifyAndGetMetaDataRows(blankFilenameMetaFile, rowError);
  },
  'blank filename metadata rows should return a validation error instead of throwing'
);
assert.strictEqual(
  rowResult,
  false,
  'blank filename metadata rows should fail validation'
);
assert.match(
  rowError.details,
  /filename in line\s*:?\s*2/i,
  'blank filename validation should identify the affected row'
);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  const uploadHandler = tempFileHandler({ tempFileDir: os.tmpdir() }, 'dataset', 'sample.csv');
  uploadHandler.dataHandler(Buffer.from('value'));
  uploadHandler.complete();

  const expectedHash = '2063c1608d6e0baf80249c42e2be5804';
  assert.strictEqual(uploadHandler.getHash(), expectedHash);
  assert.strictEqual(
    uploadHandler.getHash(),
    expectedHash,
    'temporary-file upload checksums should be stable across repeated reads'
  );

  const tempFilePath = uploadHandler.getFilePath();
  await wait(50);
  fs.unlinkSync(tempFilePath);

  let uncaughtCleanupError = null;
  const onUncaughtException = (error) => {
    uncaughtCleanupError = error;
  };

  process.once('uncaughtException', onUncaughtException);
  uploadHandler.cleanup();
  await wait(50);
  process.removeListener('uncaughtException', onUncaughtException);

  assert.strictEqual(
    uncaughtCleanupError,
    null,
    'cleanup should ignore missing temp files instead of crashing the process'
  );
})().catch((error) => {
  console.error(error);
  process.exit(1);
});

const blankFilenameModifyMetaFile = path.join(tempDir, 'blank-filename-modify.csv');
fs.writeFileSync(
  blankFilenameModifyMetaFile,
  [
    'oldfilename,filename,datasource,uniqueid,institutioncode,cataloguenumber,genus,specificepithet,patch,lightangle1,lightangle2,probeangle1,probeangle2,replicate',
    'old.csv,,F,U1,INST,1,Genus,species,patch,1,2,3,4,1'
  ].join('\n')
);

const modifyError = {};
let modifyResult;
assert.doesNotThrow(
  () => {
    modifyResult = verificationHelper.modifyVerifyAndGetMetaDataRows(blankFilenameModifyMetaFile, modifyError);
  },
  'blank filename modification rows should return a validation error instead of throwing'
);
assert.strictEqual(
  modifyResult,
  false,
  'blank filename modification rows should fail validation'
);
assert.match(
  modifyError.details,
  /filename in line\s*:?\s*2/i,
  'blank filename modification validation should identify the affected row'
);

const spacedFilenameMetaFile = path.join(tempDir, 'spaced-filename.csv');
fs.writeFileSync(
  spacedFilenameMetaFile,
  [
    'filename,datasource,uniqueid,genus,specificepithet,patch,lightangle1,lightangle2,probeangle1,probeangle2,replicate',
    '  field-notes.csv  ,F,U1,Genus,species,patch,1,2,3,4,1'
  ].join('\n')
);

const spacedFilenameError = {};
const spacedFilenameRows = verificationHelper.verifyAndGetMetaDataRows(
  spacedFilenameMetaFile,
  spacedFilenameError
);
assert.ok(
  Array.isArray(spacedFilenameRows),
  'new submission metadata with padded filenames should still validate'
);
assert.strictEqual(
  spacedFilenameRows[0].filename,
  'field-notes.csv',
  'new submission metadata should trim filename values before saving'
);

const spacedModifyMetaFile = path.join(tempDir, 'spaced-filename-modify.csv');
fs.writeFileSync(
  spacedModifyMetaFile,
  [
    'oldfilename,filename,datasource,uniqueid,institutioncode,cataloguenumber,genus,specificepithet,patch,lightangle1,lightangle2,probeangle1,probeangle2,replicate',
    '  old.csv  ,  new.csv  ,F,U1,INST,1,Genus,species,patch,1,2,3,4,1'
  ].join('\n')
);

const spacedModifyError = {};
const spacedModifyRows = verificationHelper.modifyVerifyAndGetMetaDataRows(
  spacedModifyMetaFile,
  spacedModifyError
);
assert.ok(
  Array.isArray(spacedModifyRows),
  'modification metadata with padded filenames should still validate'
);
assert.strictEqual(
  spacedModifyRows[0].oldfilename,
  'old.csv',
  'modification metadata should trim oldfilename values before branching on them'
);
assert.strictEqual(
  spacedModifyRows[0].filename,
  'new.csv',
  'modification metadata should trim filename values before saving'
);
