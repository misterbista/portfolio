// Development: Next.js on Bun, plus Bun's bundler watching the dither worker.
const worker = Bun.spawn(
  ["bun", "build", "app/dither.worker.ts", "--outfile=public/dither-worker.js", "--target=browser", "--format=esm", "--watch"],
  { stdout: "ignore", stderr: "inherit" },
);
const next = Bun.spawn(["bun", "--bun", "next", "dev", ...process.argv.slice(2)], { stdio: ["inherit", "inherit", "inherit"] });

const stop = () => {
  worker.kill();
  next.kill();
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
process.exitCode = await next.exited;
worker.kill();
