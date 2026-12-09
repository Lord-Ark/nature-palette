exports.parseJsonArray = function(value) {
  if (typeof value !== 'string') {
    return null;
  }

  try {
    var parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed : null;
  } catch (err) {
    return null;
  }
};
