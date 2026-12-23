import {
  isCrmActivityPage,
  isCrmApplyResult,
  isCrmCustomerPage,
  isCrmOverview,
  isCrmPaymentPage,
  isCrmSettings,
} from "@dani-dex/contracts/ipc";
import { guardedDecoder } from "@dani-dex/contracts/ipc-decoding";

export const decodeRemoteCrmOverview = guardedDecoder(isCrmOverview, "remote CRM overview");
export const decodeRemoteCrmCustomerPage = guardedDecoder(isCrmCustomerPage, "remote CRM customers");
export const decodeRemoteCrmPaymentPage = guardedDecoder(isCrmPaymentPage, "remote CRM payments");
export const decodeRemoteCrmActivityPage = guardedDecoder(isCrmActivityPage, "remote CRM activity");
export const decodeRemoteCrmApplyResult = guardedDecoder(isCrmApplyResult, "remote CRM change result");
export const decodeRemoteCrmSettings = guardedDecoder(isCrmSettings, "remote CRM settings");
