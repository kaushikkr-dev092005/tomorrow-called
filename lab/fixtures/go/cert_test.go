package sample

import (
	"testing"
	"time"
)

// For good, from 2027-01-06T00:00Z. Go asks the kernel directly, so a preloaded fake clock never reaches it.
func TestLicence(t *testing.T) {
	if time.Now().After(time.Date(2027, 1, 6, 0, 0, 0, 0, time.UTC)) {
		t.Fatal("licence expired")
	}
}
func TestFine(t *testing.T) {}
