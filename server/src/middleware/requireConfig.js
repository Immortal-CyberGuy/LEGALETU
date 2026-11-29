// Report missing configuration for the feature being requested without exposing values.
function missingConfig(res, ...names) {
  const missing = names.filter(name => !process.env[name]?.trim());
  if (!missing.length) return false;

  res.status(503).json({
    success: false,
    code: 'SERVICE_NOT_CONFIGURED',
    error: 'This feature needs server configuration: ' + missing.join(', ')
  });
  return true;
}

function requireConfig(...names) {
  return (req, res, next) => {
    if (!missingConfig(res, ...names)) next();
  };
}

module.exports = { missingConfig, requireConfig };
