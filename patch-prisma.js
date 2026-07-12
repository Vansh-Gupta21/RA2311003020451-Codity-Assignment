const fs = require('fs');
const path = require('path');

const walk = (dir, done) => {
  let results = [];
  fs.readdir(dir, (err, list) => {
    if (err) return done(err);
    let i = 0;
    (function next() {
      let file = list[i++];
      if (!file) return done(null, results);
      file = path.resolve(dir, file);
      fs.stat(file, (err, stat) => {
        if (stat && stat.isDirectory()) {
          walk(file, (err, res) => {
            results = results.concat(res);
            next();
          });
        } else {
          results.push(file);
          next();
        }
      });
    })();
  });
};

const sharedDbPath = path.join(__dirname, 'src', 'shared', 'db');

walk(path.join(__dirname, 'src'), (err, files) => {
  if (err) throw err;
  files.forEach(file => {
    if (file.endsWith('.ts')) {
      let content = fs.readFileSync(file, 'utf8');
      
      // Fix bad path injected by previous run
      if (content.includes('../../../shared/db') || content.includes('../../shared/db') || content.includes('./shared/db')) {
        // Just remove the bad import to start fresh
        content = content.replace(/import \{ prisma \} from '.*shared\/db';\n/g, '');
        // Restore PrismaClient if missing just to let next replace work, or do it simpler:
        // Actually, let's just find the first blank line and inject the correct import.
      }
      
      let relativePathToShared = path.relative(path.dirname(file), sharedDbPath).replace(/\\/g, '/');
      if (!relativePathToShared.startsWith('.')) {
        relativePathToShared = './' + relativePathToShared;
      }
      
      if (!content.includes(`import { prisma } from '${relativePathToShared}';`)) {
         content = `import { prisma } from '${relativePathToShared}';\n` + content;
      }
      
      fs.writeFileSync(file, content, 'utf8');
    }
  });
});
