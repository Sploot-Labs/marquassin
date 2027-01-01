/** Where a document is kept: `account:<id>` or `group:<id>`. This is the id. */
export const idOfScope = (scope: string): string => scope.slice(scope.indexOf(':') + 1);
