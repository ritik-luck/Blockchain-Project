import { ExternalProvider } from "ethers";

declare global {
    interface Window {
        ethereum?: ExternalProvider & {
            on: (event: string, callback: (...args: unknown[]) => void) => void;
            removeListener: (event: string, callback: (...args: unknown[]) => void) => void;
        };
    }
}

export { };
