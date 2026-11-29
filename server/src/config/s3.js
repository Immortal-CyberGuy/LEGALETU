const AWS = require('aws-sdk');

let client;
function getS3() {
  // The SDK uses standard AWS credentials, including temporary credentials or an IAM role.
  if (!client) client = new AWS.S3({ region: process.env.AWS_REGION });
  return client;
}

// Preserve the client export used by the legacy document routes.
module.exports = { getS3, get s3() { return getS3(); } };
