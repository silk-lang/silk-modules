import { spawn } from 'node:child_process';
// Keep synthetic input off the user's display and avoid display-number races.
export async function startDisplay() {
  const server = spawn("Xvfb", ["-displayfd","3","-screen", "0", "1280x800x24", "-nolisten", "tcp"],
                       { stdio: ["ignore","ignore","inherit","pipe"] });
  try {
    const number = await new Promise((resolve,reject)=>{
      server.on("error",reject);
      server.on("exit",()=>reject(new Error("Cannot start Xvfb")));
      server.stdio[3].once("data",data=>resolve(data.toString().trim()));
    });
    if (!/^\d+$/.test(number)) throw new Error("Invalid Xvfb display");
    process.env.DISPLAY = ":"+number;
    return server;
  } catch (error) {
    server.kill();
    throw error;
  }
}
