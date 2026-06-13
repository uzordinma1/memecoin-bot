/**
 * LOGGER
 * Winston-based structured logging with file output
 */

import { createLogger, format, transports } from 'winston';
import fs from 'fs';

fs.mkdirSync('./logs', { recursive: true });
fs.mkdirSync('./data', { recursive: true });

const { combine, timestamp, colorize, printf, errors } = format;

const logFormat = printf(({ level, message, timestamp, stack }) => {
  const ts = timestamp.slice(11, 19); // HH:MM:SS
  return stack
    ? `[${ts}] ${level}: ${message}\n${stack}`
    : `[${ts}] ${level}: ${message}`;
});

export const logger = createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: combine(
    errors({ stack: true }),
    timestamp(),
    logFormat,
  ),
  transports: [
    // Console output with colors
    new transports.Console({
      format: combine(
        colorize({ all: true }),
        timestamp(),
        logFormat,
      ),
    }),
    // Rotating daily log file
    new transports.File({
      filename: './logs/bot.log',
      maxsize:  10 * 1024 * 1024, // 10MB
      maxFiles: 5,
    }),
    // Errors only
    new transports.File({
      filename: './logs/errors.log',
      level:    'error',
      maxsize:  5 * 1024 * 1024,
      maxFiles: 3,
    }),
  ],
});
