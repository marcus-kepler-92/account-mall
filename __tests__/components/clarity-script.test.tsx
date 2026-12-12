/**
 * @jest-environment jsdom
 */
import { render } from "@testing-library/react"

let mockPathname = "/"
jest.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
}))

// next/script 在 jsdom 里不会真正插入脚本，这里替换成可断言的 <script>
jest.mock("next/script", () => ({
  __esModule: true,
  default: ({ id, children }: { id: string; children: string }) => (
    <script id={id} data-testid="clarity">{children}</script>
  ),
}))

function loadComponent(projectId: string | undefined) {
  if (projectId === undefined) delete process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID
  else process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID = projectId
  let mod: typeof import("@/app/components/clarity-script") | undefined
  jest.isolateModules(() => {
    mod = require("@/app/components/clarity-script")
  })
  return mod!.ClarityScript
}

describe("ClarityScript", () => {
  const originalEnv = process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID

  afterEach(() => {
    mockPathname = "/"
    if (originalEnv === undefined) delete process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID
    else process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID = originalEnv
  })

  it("injects the Clarity tag with the project id on storefront pages", () => {
    const ClarityScript = loadComponent("abc123xyz")
    mockPathname = "/products/foo"
    const { getByTestId } = render(<ClarityScript />)
    expect(getByTestId("clarity").textContent).toContain('"abc123xyz"')
    expect(getByTestId("clarity").textContent).toContain("https://www.clarity.ms/tag/")
  })

  it("renders nothing when no project id is configured", () => {
    const ClarityScript = loadComponent(undefined)
    const { container } = render(<ClarityScript />)
    expect(container.innerHTML).toBe("")
  })

  it("ignores a project id that is not alphanumeric", () => {
    const ClarityScript = loadComponent('x");alert(1);//')
    const { container } = render(<ClarityScript />)
    expect(container.innerHTML).toBe("")
  })

  it.each(["/admin", "/admin/login", "/distributor/orders"])("does not load on %s", (path) => {
    const ClarityScript = loadComponent("abc123xyz")
    mockPathname = path
    const { container } = render(<ClarityScript />)
    expect(container.innerHTML).toBe("")
  })
})
