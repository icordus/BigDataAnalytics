class Timer {
    // Timer Management
    // --------------------
    static startTimer(file, timerName) {
        file.timers = file.timers || [];
        file.timers[timerName] = process.hrtime.bigint();
        return file;
    }

    static endTimer(file, timerName) {
        let end = process.hrtime.bigint();
        let start = file.timers[timerName] || end;
        file.timers[timerName] = end-start;
        return file;
    }

    static getTimers(file) { return file.timers; }

    static getDurationMilliseconds(file, timerName) {
        const duration = file.timers[timerName];
        if (typeof duration !== 'bigint') {
            throw new TypeError(`Timer "${timerName}" has not been completed.`);
        }
        return Number(duration) / 1_000_000;
    }

    static getElapsedMilliseconds(startTime) {
        if (typeof startTime !== 'bigint') {
            throw new TypeError('Timer start time must be a bigint.');
        }
        return Number(process.hrtime.bigint() - startTime) / 1_000_000;
    }
}


module.exports = Timer;
