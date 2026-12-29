#!/bin/bash
set -eu
mkdir -p dist/server dist/.openai
cp .openai/hosting.json dist/.openai/
cp -R drizzle dist/.openai/
node scripts/bundle.mjs
