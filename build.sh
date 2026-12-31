#!/bin/sh
cd "$(dirname "$0")" && node_modules/.bin/esbuild src/main.js --bundle --minify --format=iife --target=es2019 --loader:.glb=binary --outfile=game.bundle.js
