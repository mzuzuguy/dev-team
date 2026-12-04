import os from "node:os";

// Some Windows-hosted Node builds cannot resolve the current account through
// libuv. tsx uses os.userInfo() only to name its private temporary directory.
if (process.platform === "win32") {
  try {
    os.userInfo();
  } catch {
    const username = process.env.USERNAME ?? process.env.USER ?? "local";
    os.userInfo = () => ({
      uid: -1,
      gid: -1,
      username,
      homedir: os.homedir(),
      shell: null,
    });
  }
}
