// Development only: forwards API calls from the dev server (3000) to Express (5001)
const { createProxyMiddleware } = require('http-proxy-middleware');

module.exports = (app) => {
  app.use('/api', createProxyMiddleware({ target: 'http://localhost:5001' }));
};
