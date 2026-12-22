# The benchmark

`app.tsx` is the keyed table of [js-framework-benchmark](https://github.com/krausest/js-framework-benchmark), the one most
frameworks are measured by. It runs inside that repository, next to the others:

```sh
git clone --depth 1 https://github.com/krausest/js-framework-benchmark bench && cd bench
(cd server && npm ci) && (cd webdriver-ts && npm ci && npx tsc)
for f in preact-hooks preact-classes preact-signals solid; do (cd frameworks/keyed/$f && npm ci && npm run build-prod); done

# lean, as one more framework: solid's page, a package.json, a lock file, and the bundle
mkdir -p frameworks/keyed/lean/dist
cp frameworks/keyed/solid/index.html frameworks/keyed/lean/
echo '{"name":"lean","version":"1.0.0","js-framework-benchmark":{"frameworkVersion":"1"},"scripts":{"build-prod":"exit 0"}}' > frameworks/keyed/lean/package.json
echo '{"name":"lean","version":"1.0.0","lockfileVersion":3,"packages":{}}' > frameworks/keyed/lean/package-lock.json
(cd <this repository>/lean && bun build bench/app.tsx --minify --outfile <bench>/frameworks/keyed/lean/dist/main.js)

(cd server && npm start &)
cd webdriver-ts && node dist/benchmarkRunner.js --headless --framework keyed/lean keyed/preact-hooks --benchmark 01_ 02_
```

Results land in `webdriver-ts/results/*.json`. Compare only numbers of one run on one machine: another machine, or
another load on it, moves them all.
