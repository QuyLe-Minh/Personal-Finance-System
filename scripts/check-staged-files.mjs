import {spawnSync} from 'node:child_process';

// Check the entire proposed index, including files staged with git add -f.
const tracked=spawnSync('git',['ls-files','--cached','-z'],{encoding:'utf8'});
if(tracked.status!==0){process.stderr.write(tracked.stderr);process.exit(1);}
const result=spawnSync('git',['check-ignore','--no-index','--stdin','-z'],{input:tracked.stdout,encoding:'utf8'});
if(result.status!==0&&result.status!==1){process.stderr.write(result.stderr);process.exit(1);}
const blocked=result.stdout.split('\0').filter(Boolean);
if(blocked.length){
 console.error('Commit blocked: these staged files are excluded by the repository privacy rules:');
 for(const path of blocked)console.error(`  ${JSON.stringify(path)}`);
 console.error('Remove them from the index without deleting your local copy: git rm --cached -- <path>');
 console.error('Keep databases, exports, screenshots and credentials outside version control.');
 process.exit(1);
}
console.log('Staged-file check passed. Review git diff --cached for sensitive content before committing.');
