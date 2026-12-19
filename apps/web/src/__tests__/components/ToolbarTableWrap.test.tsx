import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Toolbar } from "../../components/Editor/Toolbar";
import { StorageProvider } from "../../storage/StorageContext";

describe("Toolbar 发布偏好", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: vi.fn((key: string) => store.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => {
        store.set(key, String(value));
      }),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("默认略过公众号正文首标题，显式开启后记住选择", () => {
    const toolbar = (
      <StorageProvider>
        <Toolbar onInsert={vi.fn()} />
      </StorageProvider>
    );
    const view = render(toolbar);
    fireEvent.click(
      screen.getByRole("button", { name: "复制到公众号时保留标题：关闭" }),
    );
    view.unmount();
    render(toolbar);
    expect(
      screen.getByRole("button", { name: "复制到公众号时保留标题：开启" }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("在外链转脚注旁切换并立即更新按钮状态", () => {
    render(
      <StorageProvider>
        <Toolbar onInsert={vi.fn()} />
      </StorageProvider>,
    );

    const footnoteButton = screen.getByRole("button", {
      name: "外链转脚注：开启",
    });
    const tableWrapButton = screen.getByRole("button", {
      name: "表格自动换行：关闭",
    });
    expect(
      footnoteButton.compareDocumentPosition(tableWrapButton) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    fireEvent.click(tableWrapButton);

    expect(
      screen.getByRole("button", { name: "表格自动换行：开启" }),
    ).toHaveClass("active");
    expect(localStorage.getItem("wemd-table-wrap")).toBe("true");
  });
});
