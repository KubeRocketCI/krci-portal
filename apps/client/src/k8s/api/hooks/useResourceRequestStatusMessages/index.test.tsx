import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useRequestStatusMessages } from "./index";
import { k8sOperation } from "@my-project/shared";

// Mock showToast
const mockShowToast = vi.fn();
vi.mock("@/core/components/Snackbar", () => ({
  showToast: (...args: unknown[]) => mockShowToast(...args),
}));

describe("useRequestStatusMessages", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("showBeforeRequestMessage", () => {
    it.each([
      [k8sOperation.create, undefined, "Applying resource"],
      [k8sOperation.update, undefined, "Updating resource"],
      [k8sOperation.delete, undefined, "Deleting resource"],
      [k8sOperation.create, "MyResource", "Applying MyResource"],
    ])("shows the default %s message (entity name %s)", (operation, entityName, message) => {
      const { result } = renderHook(() => useRequestStatusMessages());

      act(() => {
        result.current.showBeforeRequestMessage(operation, { entityName });
      });

      expect(mockShowToast).toHaveBeenCalledWith(message, "info", { duration: 2000 });
    });

    it("should show custom message when provided", () => {
      const { result } = renderHook(() => useRequestStatusMessages());

      act(() => {
        result.current.showBeforeRequestMessage(k8sOperation.create, {
          customMessage: {
            message: "Custom loading message",
            options: { duration: 3000 },
          },
        });
      });

      // Custom duration from options overrides default duration
      expect(mockShowToast).toHaveBeenCalledWith("Custom loading message", "info", { duration: 3000 });
    });

    it("should merge custom message options with default duration", () => {
      const { result } = renderHook(() => useRequestStatusMessages());

      act(() => {
        result.current.showBeforeRequestMessage(k8sOperation.create, {
          customMessage: {
            message: "Custom message",
            options: { route: { to: "/" } },
          },
        });
      });

      expect(mockShowToast).toHaveBeenCalledWith("Custom message", "info", {
        duration: 2000,
        route: { to: "/" },
      });
    });
  });

  describe("showRequestSuccessMessage", () => {
    it.each([
      [k8sOperation.create, undefined, "Resource has been successfully applied"],
      [k8sOperation.update, undefined, "Resource has been successfully updated"],
      [k8sOperation.delete, undefined, "Resource has been successfully deleted"],
      [k8sOperation.create, "MyResource", "MyResource has been successfully applied"],
    ])("shows the default %s message (entity name %s)", (operation, entityName, message) => {
      const { result } = renderHook(() => useRequestStatusMessages());

      act(() => {
        result.current.showRequestSuccessMessage(operation, { entityName });
      });

      expect(mockShowToast).toHaveBeenCalledWith(message, "success", { duration: 5000 });
    });

    it("should show custom success message when provided", () => {
      const { result } = renderHook(() => useRequestStatusMessages());

      act(() => {
        result.current.showRequestSuccessMessage(k8sOperation.create, {
          customMessage: {
            message: "Custom success message",
            options: { duration: 10000 },
          },
        });
      });

      expect(mockShowToast).toHaveBeenCalledWith("Custom success message", "success", { duration: 10000 });
    });
  });

  describe("showRequestErrorMessage", () => {
    it.each([
      [k8sOperation.create, undefined, "Failed to apply resource"],
      [k8sOperation.update, undefined, "Failed to update resource"],
      [k8sOperation.delete, undefined, "Failed to delete resource"],
      [k8sOperation.create, "MyResource", "Failed to apply MyResource"],
    ])("shows the default %s message (entity name %s)", (operation, entityName, message) => {
      const { result } = renderHook(() => useRequestStatusMessages());

      act(() => {
        result.current.showRequestErrorMessage(operation, { entityName });
      });

      expect(mockShowToast).toHaveBeenCalledWith(message, "error", { duration: 5000 });
    });

    it("should show custom error message when provided", () => {
      const { result } = renderHook(() => useRequestStatusMessages());

      act(() => {
        result.current.showRequestErrorMessage(k8sOperation.create, {
          customMessage: {
            message: "Custom error message",
            options: { duration: 10000 },
          },
        });
      });

      expect(mockShowToast).toHaveBeenCalledWith("Custom error message", "error", { duration: 10000 });
    });
  });

  describe("showRequestErrorDetailedMessage", () => {
    it.each([
      [new Error("Something went wrong"), "Error: Something went wrong"],
      ["String error", "String error"],
      [null, "An error occurred"],
      [undefined, "An error occurred"],
      [{ toString: (): string => "Custom error string" }, "Custom error string"],
    ])("shows the detailed message for %s", (error, message) => {
      const { result } = renderHook(() => useRequestStatusMessages());

      act(() => {
        result.current.showRequestErrorDetailedMessage(error);
      });

      expect(mockShowToast).toHaveBeenCalledWith(message, "error", { duration: 5000 });
    });
  });
});
