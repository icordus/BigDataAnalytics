class Clone {

    constructor(sourceName, targetName, sourceChunk, targetChunk) {
        this.sourceName = sourceName;
        this.sourceStart = sourceChunk[0].lineNumber;
        this.sourceEnd = sourceChunk[sourceChunk.length -1].lineNumber;
        this.sourceChunk = sourceChunk;
        this.targetChunk = targetChunk;

        this.targets = [{ name: targetName, startLine: targetChunk[0].lineNumber }];
    }

    equals(clone) {
        return this.sourceName == clone.sourceName &&
            this.sourceStart == clone.sourceStart &&
            this.sourceEnd == clone.sourceEnd;
    }

    addTarget(clone) {
        for (const target of clone.targets) {
            const alreadyAdded = this.targets.some(existing =>
                existing.name === target.name && existing.startLine === target.startLine
            );
            if (!alreadyAdded) {
                this.targets.push(target);
            }
        }
    }

    maybeExpandWith(clone) {
        if (this.sourceName !== clone.sourceName ||
            this.targets.length !== 1 ||
            clone.targets.length !== 1 ||
            this.targets[0].name !== clone.targets[0].name) {
            return false;
        }

        const sourceLast = this.sourceChunk[this.sourceChunk.length - 1].lineNumber;
        const targetLast = this.targetChunk[this.targetChunk.length - 1].lineNumber;
        const sourceOverlap = this.sourceChunk.length > 1 &&
            sourceLast === clone.sourceChunk[clone.sourceChunk.length - 2].lineNumber;
        const targetOverlap = this.targetChunk.length > 1 &&
            targetLast === clone.targetChunk[clone.targetChunk.length - 2].lineNumber;
        const overlaps = sourceOverlap && targetOverlap;
        const adjacent = sourceLast + 1 === clone.sourceChunk[0].lineNumber &&
            targetLast + 1 === clone.targetChunk[0].lineNumber;

        if (!overlaps && !adjacent) {
            return false;
        }

        const sourceAdditions = overlaps
            ? clone.sourceChunk.slice(-1)
            : clone.sourceChunk;
        const targetAdditions = overlaps
            ? clone.targetChunk.slice(-1)
            : clone.targetChunk;
        this.sourceChunk = this.sourceChunk.concat(sourceAdditions);
        this.targetChunk = this.targetChunk.concat(targetAdditions);
        this.sourceEnd = this.sourceChunk[this.sourceChunk.length - 1].lineNumber;
        return true;
    }
}

module.exports = Clone;
