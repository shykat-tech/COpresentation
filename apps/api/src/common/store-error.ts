import { Logger, ServiceUnavailableException } from '@nestjs/common';

const log = new Logger('Storage');

/**
 * The database or file storage said no. People read what didn't happen and what to do; the technical reason only
 * goes to the log. `what` finishes "Couldn’t …": "save the deck".
 */
export function storeError(what: string, detail?: string): ServiceUnavailableException {
  log.error(`Could not ${what}: ${detail || 'unknown error'}`);
  return new ServiceUnavailableException(`Couldn’t ${what} just now. Try again in a moment.`);
}
