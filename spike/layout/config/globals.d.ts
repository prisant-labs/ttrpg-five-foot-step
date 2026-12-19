// The explicit list of globals. No DOM library is loaded, so every browser name not declared here is an error.
// window and navigator are declared with only the members the editor sections use, so a member such as
// window.open or navigator.clipboard is a type error.
declare const window: { devicePixelRatio: number; matchMedia(q: string): any; addEventListener(...a: any[]): void };
declare const navigator: { userAgent: string };
declare function setTimeout(...a: any[]): any;
declare function clearTimeout(...a: any[]): any;
declare const performance: any;
declare function requestAnimationFrame(...a: any[]): any;
declare const ResizeObserver: any;
declare const crypto: any;
