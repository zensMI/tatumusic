use std::sync::{Arc, Mutex};
use tokio::sync::Semaphore;

#[derive(Clone)]
pub struct Queue {
    pub semaphore: Arc<Semaphore>,
    limit: Arc<Mutex<usize>>,
}

impl Queue {
    pub fn new(max_concurrent: usize) -> Self {
        let limit = max_concurrent.clamp(1, 6);
        Self {
            semaphore: Arc::new(Semaphore::new(limit)),
            limit: Arc::new(Mutex::new(limit)),
        }
    }

    pub fn limit(&self) -> usize {
        *self.limit.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Resize the queue limit while the app is running.
    /// Increasing adds permits immediately; decreasing removes permits as soon as
    /// active downloads release them.
    pub fn set_limit(&self, new_limit: usize) {
        let new_limit = new_limit.clamp(1, 6);
        let mut current = self.limit.lock().unwrap_or_else(|e| e.into_inner());
        if new_limit > *current {
            self.semaphore.add_permits(new_limit - *current);
            *current = new_limit;
        } else if new_limit < *current {
            let diff = *current - new_limit;
            *current = new_limit;
            let sem = self.semaphore.clone();
            tokio::spawn(async move {
                for _ in 0..diff {
                    if let Ok(permit) = sem.acquire().await {
                        permit.forget();
                    }
                }
            });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn queue_limit_is_clamped_and_can_resize() {
        let q = Queue::new(99);
        assert_eq!(q.limit(), 6);
        assert_eq!(q.semaphore.available_permits(), 6);
        q.set_limit(2);
        assert_eq!(q.limit(), 2);
        tokio::task::yield_now().await;
        assert_eq!(q.semaphore.available_permits(), 2);
        q.set_limit(4);
        assert_eq!(q.limit(), 4);
        assert_eq!(q.semaphore.available_permits(), 4);
    }
}
