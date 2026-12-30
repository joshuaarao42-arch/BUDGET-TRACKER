const path = require('path');
const { createApp } = require('./app');
const { fileStore } = require('./db');

const app = createApp(fileStore);
const PORT = process.env.PORT || 3000;

// Only these files are public. Serving the whole folder would also expose
// data.json (password hashes) and the server source code.
for (const file of ['index.html', 'style.css', 'script.js']) {
  app.get(`/${file}`, (req, res) => res.sendFile(path.join(__dirname, file)));
}

app.get(/^(?!\/api).*/, (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Vault API running at http://localhost:${PORT}`);
});
