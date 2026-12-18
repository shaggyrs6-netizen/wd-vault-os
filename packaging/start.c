// Type 1 AppImage. Extract only AppRun into a private temporary directory.
#include <unistd.h>
#include <limits.h>
int main(void) {
    char path[PATH_MAX];
    ssize_t n=readlink("/proc/self/exe",path,sizeof(path));
    if(n<=0 || n>=PATH_MAX) return 1;
    path[n]=0;
    execl("/usr/bin/python","python","-I","-B","-c",
      "import os,sys,tempfile,subprocess as sp,pathlib\n"
      "with tempfile.TemporaryDirectory() as d:\n"
      " p=pathlib.Path(d)/'AppRun'\n"
      " with p.open('xb') as f:sp.run(['/usr/bin/bsdtar','-xOf',sys.argv[1],'AppRun'],stdout=f,check=True)\n"
      " sys.exit(sp.call(['/usr/bin/python','-IB',str(p)]))",path,(char *)0);
    return 1;
}
