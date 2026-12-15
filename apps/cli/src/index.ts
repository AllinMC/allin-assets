#!/usr/bin/env bun
import { run } from './cli'

process.exit(run(process.argv.slice(2)))
